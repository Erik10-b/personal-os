import { describe,expect,it } from "vitest";
import { eventPayload,encrypt,decrypt } from "@/lib/outlook/graph";

describe("Outlook mirror payload",()=>{
  it("uses UTC with the correct offset and defaults to one hour",()=>{
    expect(eventPayload({title:"Termin",starts_at:"2026-12-17T14:00:00+01:00",ends_at:null,reminder_minutes:30}))
      .toMatchObject({subject:"Termin",start:{dateTime:"2026-12-17T13:00:00.000",timeZone:"UTC"},
      end:{dateTime:"2026-12-17T14:00:00.000",timeZone:"UTC"},isReminderOn:true,reminderMinutesBeforeStart:30});
  });
  it("keeps explicit end and reminder in summer time",()=>{
    expect(eventPayload({title:"Termin",starts_at:"2026-07-01T10:00:00+02:00",ends_at:"2026-07-01T11:30:00+02:00",reminder_minutes:60}))
      .toMatchObject({start:{dateTime:"2026-07-01T08:00:00.000"},end:{dateTime:"2026-07-01T09:30:00.000"},reminderMinutesBeforeStart:60});
  });
  it("encrypts refresh tokens with authenticated encryption",()=>{
    const old = process.env.OUTLOOK_ENCRYPTION_KEY;
    process.env.OUTLOOK_ENCRYPTION_KEY = Buffer.alloc(32,42).toString("base64");
    try {
      const ciphertext = encrypt("test refresh token");
      expect(ciphertext).not.toContain("test refresh token");
      expect(decrypt(ciphertext)).toBe("test refresh token");
      expect(encrypt("test refresh token")).not.toBe(ciphertext);
      const tampered = Buffer.from(ciphertext,"base64"); tampered[30] ^= 1;
      expect(()=>decrypt(tampered.toString("base64"))).toThrow();
    } finally { if(old === undefined) delete process.env.OUTLOOK_ENCRYPTION_KEY; else process.env.OUTLOOK_ENCRYPTION_KEY=old; }
  });
});
