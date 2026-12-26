export const extras = ['Shoot + edit', 'Editing only', 'Something else'];
export const stages = ['New', 'Contacted', 'Booked', 'Closed'];
export const fieldLimits = { name: 100, phone: 25, instagram: 80, type: 55, date: 10, location: 150, budget: 60, brief: 1600 };
export function today() {
  return new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Kolkata'}).format(new Date());
}
export function validate(v, types) {
  const errors = {};
  for (const [key, max] of Object.entries(fieldLimits)) {
    if (v[key]?.length > max) errors[key] = 'Limit this field to ' + max + ' characters.';
  }
  if (!v.name.trim()) errors.name = 'Please tell us your name.';
  if (!/^[+()\d .-]+$/.test(v.phone) || !/^\d{8,15}$/.test(v.phone.replace(/\D/g, ''))) errors.phone = 'Enter a phone number with 8 to 15 digits.';
  if (!types.includes(v.type)) errors.type = 'Choose a project type.';
  if (v.brief.trim().length < 10) errors.brief = 'Add a short description (at least 10 characters).';
  if (v.date && (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || !Number.isFinite(Date.parse(v.date)) ||
    new Date(v.date).toISOString().slice(0,10) !== v.date || v.date < today())) errors.date = 'Choose today or a future date.';
  return errors;
}
