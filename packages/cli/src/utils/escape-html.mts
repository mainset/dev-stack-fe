/** {text} to put into HTML: shown as it is, never read as markup. */
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);

export { escapeHtml };
