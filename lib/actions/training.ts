"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getWorkoutSessions } from "@/lib/services/training";
import { lastSetsByName } from "@/lib/trainingCoach";
import type { NormalizedSet } from "@/lib/trainingUtils";
import { plannedSets, type TrainingSeed } from "@/lib/trainingSeed";

const DEFAULT_SET_COUNT = 2;

export async function deleteSession(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();

  const { error } = await supabase.from("workout_sessions").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

/**
 * Startet eine neue (offene) Session. Vorlagen bestimmen die Anzahl der Sätze,
 * die Werte der letzten abgeschlossenen Ausführung dienen als Startvorschläge.
 * Ohne Vorlage entsteht eine leere Session.
 */
export async function startSession(formData: FormData) {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");
  const userId = userData.user.id;

  const templateId = formData.get("template_id") ? String(formData.get("template_id")) : "";
  const sessionDate = String(formData.get("session_date"));

  let title: string | null = null;
  let seed: TrainingSeed[] = [];

  if (templateId) {
    const { data: template } = await supabase
      .from("workout_templates")
      .select("name")
      .eq("id", templateId)
      .maybeSingle();
    title = template?.name ?? "Training";

    const { data: templateExercises, error: exErr } = await supabase
      .from("workout_template_exercises")
      .select("*")
      .eq("template_id", templateId)
      .order("order_index", { ascending: true });
    if (exErr) throw exErr;

    seed = (templateExercises ?? []).map((ex) => ({
      name: ex.name,
      sets: ex.default_sets,
      reps: ex.default_reps,
      weight_kg: ex.default_weight_kg,
    }));
  } else {
    title = formData.get("title") ? String(formData.get("title")) : "Freies Training";
  }

  let previousSets = new Map<string, NormalizedSet[]>();
  if (templateId && seed.length) {
    const recent = await getWorkoutSessions(30);
    previousSets = lastSetsByName(recent.filter((s) => s.completed_at));
  }

  const { data: session, error: sessionError } = await supabase
    .from("workout_sessions")
    .insert({ user_id: userId, session_date: sessionDate, title, completed_at: null })
    .select("id")
    .single();
  if (sessionError) throw sessionError;
  if (!session) throw new Error("Session konnte nicht angelegt werden");

  if (seed.length) {
    try {
      // order_index is explicit: bulk inserts need not preserve their input order.
      const { data: exercises, error: exInsErr } = await supabase
        .from("workout_exercises")
        .insert(seed.map((s, index) => ({
          session_id: session.id,
          user_id: userId,
          name: s.name,
          sets: s.sets,
          reps: s.reps,
          weight_kg: s.weight_kg,
          order_index: index,
        })))
        .select("id, order_index");
      if (exInsErr) throw exInsErr;
      if (exercises?.length !== seed.length) throw new Error("Vorlagenübungen konnten nicht vollständig angelegt werden.");

      const exerciseIds = new Map(exercises.map((exercise) => [exercise.order_index, exercise.id]));
      const setsToInsert = seed.flatMap((s, index) => {
        const exerciseId = exerciseIds.get(index);
        if (!exerciseId) throw new Error("Übungsreihenfolge konnte nicht zugeordnet werden.");
        return plannedSets(s, previousSets.get(s.name)).map((set) => ({
          exercise_id: exerciseId,
          user_id: userId,
          ...set,
        }));
      });
      const { error: setErr } = await supabase.from("workout_sets").insert(setsToInsert);
      if (setErr) throw setErr;
    } catch (error) {
      // Clean up a partially created session (FK cascades remove its exercises).
      const { error: cleanupError } = await supabase
        .from("workout_sessions")
        .delete()
        .eq("id", session.id)
        .eq("user_id", userId);
      if (cleanupError) {
        throw new Error("Trainingsstart fehlgeschlagen. Der Eintrag konnte nicht zurückgesetzt werden.", { cause: error });
      }
      throw error;
    }
  }

  revalidatePath("/training");
}

export async function completeSession(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("workout_sessions")
    .update({ completed_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

export async function reopenSession(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("workout_sessions").update({ completed_at: null }).eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

export async function updateSessionNote(formData: FormData) {
  const id = String(formData.get("id"));
  const note = formData.get("note") ? String(formData.get("note")) : null;
  const supabase = await createClient();
  const { error } = await supabase.from("workout_sessions").update({ note }).eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

/** Fügt der Session eine Übung mit 2 Startsätzen hinzu. */
export async function addExercise(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name || name.length > 120) throw new Error("Bitte einen Übungsnamen mit maximal 120 Zeichen eingeben.");
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");
  const userId = userData.user.id;

  const { data: exercise, error } = await supabase
    .from("workout_exercises")
    .insert({
      session_id: String(formData.get("session_id")),
      user_id: userId,
      name,
      sets: DEFAULT_SET_COUNT,
      reps: 8,
      weight_kg: 0,
    })
    .select("id")
    .single();
  if (error) throw error;
  if (exercise) {
    const setsToInsert = Array.from({ length: DEFAULT_SET_COUNT }, (_, i) => ({
      exercise_id: exercise.id,
      user_id: userId,
      position: i + 1,
      reps: 8,
      weight_kg: 0,
    }));
    const { error: setErr } = await supabase.from("workout_sets").insert(setsToInsert);
    if (setErr) throw setErr;
  }
  revalidatePath("/training");
}

export async function deleteExercise(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("workout_exercises").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

/** Fügt einer Übung einen weiteren Satz hinzu (übernimmt die Werte des letzten Satzes). */
export async function addSet(formData: FormData) {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) throw new Error("Nicht angemeldet");
  const userId = userData.user.id;

  const exerciseId = String(formData.get("exercise_id"));

  const { data: existing, error: readErr } = await supabase
    .from("workout_sets")
    .select("position, reps, weight_kg")
    .eq("exercise_id", exerciseId)
    .order("position", { ascending: false })
    .limit(1);
  if (readErr) throw readErr;

  const last = existing?.[0];
  const nextPosition = (last?.position ?? 0) + 1;

  const { error } = await supabase.from("workout_sets").insert({
    exercise_id: exerciseId,
    user_id: userId,
    position: nextPosition,
    reps: last?.reps ?? 8,
    weight_kg: last?.weight_kg ?? 0,
  });
  if (error) throw error;
  revalidatePath("/training");
}

export async function updateSet(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("workout_sets")
    .update({
      reps: Math.max(0, Math.round(Number(formData.get("reps") ?? 0))),
      weight_kg: Math.max(0, Number(formData.get("weight_kg") ?? 0)),
    })
    .eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}

export async function deleteSet(formData: FormData) {
  const id = String(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase.from("workout_sets").delete().eq("id", id);
  if (error) throw error;
  revalidatePath("/training");
}
