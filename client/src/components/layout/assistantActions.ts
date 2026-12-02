const normalize = (value: string) => value
  .normalize('NFKC')
  .toLocaleLowerCase('ar')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[؟?!.,،:;()[\]{}"']/g, ' ')
  .trim();

export const isRepairOrderCreationRequest = (message: string): boolean => {
  const text = normalize(message).replace(/^(?:(?:لو سمحت|من فضلك|ممكن|عايز|محتاج)\s+)+/, '');
  const startsWithAction = /^(افتح|انشئ|اعمل|سجل|جهز|ابدا)(?:\s|$)/.test(text);
  const mentionsRepairOrder = /امر.{0,30}(اصلاح|صيانه)|(اصلاح|صيانه).{0,30}امر/.test(text);
  return startsWithAction && mentionsRepairOrder;
};
