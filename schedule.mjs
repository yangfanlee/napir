const days = ['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-18'];
const starts = ['10:00', '10:30', '11:00', '11:30', '13:00', '13:30'];
export const slots = days.flatMap(day => starts.map(start => day + 'T' + start));
export const allowed = new Set(slots);
export const schema = `
  CREATE TABLE IF NOT EXISTS booking (
    slot TEXT PRIMARY KEY,
    name_key TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL UNIQUE
  ) STRICT
`;
