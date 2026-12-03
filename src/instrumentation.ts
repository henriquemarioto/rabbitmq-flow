/** Executado uma vez quando o servidor Next.js inicia. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { bootSimulation } = await import('./server/boot');
  bootSimulation();
}
