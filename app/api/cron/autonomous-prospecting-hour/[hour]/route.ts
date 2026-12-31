import { closeDayIfScheduled } from '@/lib/agents/scheduled-daily-close';
import { runAutonomousProspecting } from '@/lib/agents/autonomous-prospecting-cron';
import { sendScheduledNotifications } from '@/lib/push/notify';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET(request: Request, { params }: { params: Promise<{ hour: string }> }) {
  const { hour } = await params;
  if (!/^(?:[01]\d|2[0-3])$/.test(hour)) return Response.json({ error: 'Horário de execução inválido.' }, { status: 400 });
  // Side by side: closing the day or telling people must not take the time of the research, nor stop it by failing.
  const [research] = await Promise.all([
    runAutonomousProspecting(request, Number(hour)),
    closeDayIfScheduled(request).catch((error) => { console.error('[cron/daily-close] Could not close the day', error); }),
    sendScheduledNotifications(request).catch((error) => { console.error('[cron/notifications] Could not send the notices', error); })
  ]);
  return research;
}
