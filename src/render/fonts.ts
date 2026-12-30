/** Loads the typeface the templates use, so text is measured and drawn right from the first frame. Browser only. */
export async function loadFonts(url = '/fonts/space-grotesk.woff2'): Promise<void> {
  const family = 'Space Grotesk';
  const loaded = [...document.fonts].some((f) => f.family.replace(/['"]/g, '') === family && f.status === 'loaded');
  if (!loaded) {
    const face = new FontFace(family, `url(${url}) format('woff2')`, { weight: '300 700', style: 'normal', display: 'swap' });
    document.fonts.add(await face.load());
  }
  await document.fonts.ready;
}
