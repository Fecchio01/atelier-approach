import { getCurrentUser } from '@/lib/auth';
import { clientSchema, registerClient } from '@/lib/clients';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const parsed = clientSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || (parsed.data.since && new Date(`${parsed.data.since}T00:00:00-03:00`) > new Date())) {
    return Response.json({ error: 'Confira os dados: o nome é obrigatório e a data não pode ser futura.' }, { status: 400 });
  }

  try {
    const result = await registerClient(parsed.data, user.id);
    if (result.status === 'already') return Response.json({ error: 'Essa empresa já está em Clientes ativos.' }, { status: 409 });
    return Response.json({ id: result.id }, { status: 201 });
  } catch (error) {
    console.error('[clients] Could not register the client', error);
    return Response.json({ error: 'Não consegui salvar agora. Tente de novo.' }, { status: 500 });
  }
}
