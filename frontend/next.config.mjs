// Render can serve the static match page and the existing API on one origin.
// Normal Next.js and Vercel builds keep their existing behavior.
export default process.env.EXPORT_FOR_RENDER === '1' ? { output: 'export' } : {}
