






















/** O trecho entre <!--StartFragment--> e <!--EndFragment--> (formato CF_HTML), se houver. */
export function fragmentOf(html: string): string {
  const a = html.indexOf('<!--StartFragment-->'), b = html.indexOf('<!--EndFragment-->');
  return a >= 0 && b > a ? html.slice(a + 20, b) : html;
}










