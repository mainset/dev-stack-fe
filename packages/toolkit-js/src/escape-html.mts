/**
 * {text} to put into HTML, between tags or in a quoted attribute, where it is
 * shown as it is and never read as markup.
 */
const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/gu, (character) => `&#${character.charCodeAt(0)};`);

export { escapeHtml };
