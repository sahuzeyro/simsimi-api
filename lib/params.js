// lib/params.js — query/body param নিরাপদভাবে পড়া (duplicate param -> প্রথমটি)
export function firstParam(value) {
  return Array.isArray(value) ? value[0] : value;
}

export function paramString(value, maxLength = 1000) {
  const v = firstParam(value);
  if (typeof v === "string") return v.slice(0, maxLength);
  if (typeof v === "number" && Number.isFinite(v)) return String(v).slice(0, maxLength);
  return "";
}

// Body (JSON) অথবা query থেকে raw value; duplicate হলে প্রথমটি
export function paramValue(req, name) {
  return firstParam(req.body?.[name] ?? req.query?.[name]);
}

// Body অথবা query থেকে string value (object/array হলে খালি string)
export function getParam(req, name) {
  const value = paramValue(req, name);
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}
