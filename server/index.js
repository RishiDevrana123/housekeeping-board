import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const { app } = createApp({ log: true });

const server = app.listen(port, () => {
  const ai = process.env.AI_API_KEY ? 'on' : 'off (requests go to review)';
  console.log(`Housekeeping board listening on http://localhost:${port} · AI ${ai}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`\n${signal} received, closing.`);
    server.close(() => process.exit(0));
  });
}
