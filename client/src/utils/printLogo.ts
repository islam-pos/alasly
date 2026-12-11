export const getPrintableLogoUrl = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const url = value.trim();
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i.test(url)) return url;
  if (/^https?:\/\/\S+$/i.test(url)) return url;
  return '';
};
