import { getRun, start } from 'workflow/api';

import { withTimeout } from '@/lib/with-timeout';
import { prospectingCampaign } from '@/workflows/prospecting';

export async function startProspectingCampaign(campaignId: string) {
  return start(prospectingCampaign, [campaignId]);
}

export async function cancelProspectingRun(runId: string) {
  await withTimeout(getRun(runId).cancel(), 5_000, 'O cancelamento da execução anterior excedeu o tempo limite.');
}
