export async function radarD1() {
  const directory = process.env.RADAR_D1_PREVIEW_DIR;
  if (!directory) return undefined;
  const { d1PreviewDatabase } = await import("./d1-preview");
  return d1PreviewDatabase(directory);
}
