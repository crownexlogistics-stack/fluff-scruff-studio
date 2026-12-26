/**
 * The saved Terms text can contain leftover escape characters (\" and \n typed
 * as literal characters). Clean them only for display; the saved text is untouched.
 */
export function cleanTermsHtml(html: string | null | undefined): string {
  if (!html) return "";
  return html
    .replace(/\\+"/g, '"')
    .replace(/\s*(?:\\+n\s*)+(?=<\/(?:p|li|h2|h3|div)>)/g, "")
    .replace(/\s*(?:\\+n\s*){2,}/g, "<br /><br />")
    .replace(/\s*\\+n\s*/g, "<br />");
}
