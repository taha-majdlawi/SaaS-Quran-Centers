/** The center's time zone: free text the database checks (0109), with the usual ones suggested. */
const ZONES = [
  'Asia/Gaza',
  'Asia/Hebron',
  'Asia/Jerusalem',
  'Asia/Amman',
  'Asia/Damascus',
  'Asia/Beirut',
  'Asia/Baghdad',
  'Asia/Riyadh',
  'Asia/Kuwait',
  'Asia/Qatar',
  'Asia/Bahrain',
  'Asia/Dubai',
  'Asia/Muscat',
  'Asia/Aden',
  'Africa/Cairo',
  'Africa/Khartoum',
  'Africa/Tripoli',
  'Africa/Tunis',
  'Africa/Algiers',
  'Africa/Casablanca',
  'Africa/Nouakchott',
  'Europe/Istanbul',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Toronto',
  'Asia/Kuala_Lumpur',
  'Asia/Jakarta',
  'Asia/Karachi',
];

export function TimezoneInput({ defaultValue, className }: { defaultValue: string; className?: string }) {
  return (
    <>
      <input name="timezone" list="tz-list" dir="ltr" defaultValue={defaultValue} autoComplete="off" className={className} />
      <datalist id="tz-list">
        {ZONES.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
    </>
  );
}
