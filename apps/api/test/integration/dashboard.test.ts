import {
  permissionSchema,
  type CurrentUserDto,
  type DashboardDto,
  type ExecutionDto,
  type ProfileDto,
} from '@benchcheck/contracts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, sampleDocument, type TestApp } from './helpers';

let t: TestApp;

beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

async function publishedProfile(): Promise<ProfileDto> {
  const created = await t.app.inject({
    method: 'POST',
    url: '/api/profiles',
    payload: sampleDocument(),
  });
  const id = created.json<ProfileDto>().id;
  return (await t.app.inject({ method: 'POST', url: `/api/profiles/${id}/publish` })).json();
}

async function start(profileId: string, hostname: string): Promise<ExecutionDto> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/executions',
    payload: { profileId, asset: { hostname } },
  });
  expect(res.statusCode).toBe(201);
  return res.json<ExecutionDto>();
}

const getDashboard = async () => {
  const res = await t.app.inject({ method: 'GET', url: '/api/dashboard' });
  expect(res.statusCode).toBe(200);
  return res.json<DashboardDto>();
};

describe('Painel', () => {
  it('começa zerado, sem dados inventados', async () => {
    const d = await getDashboard();
    expect(d).toMatchObject({
      windowDays: 30,
      inProgress: 0,
      completedInWindow: 0,
      averageDurationMinutes: null,
      byProfile: [],
    });
    expect(d.daily).toHaveLength(30);
  });

  it('reflete atendimentos reais: em andamento, concluído com pendência e cancelado', async () => {
    const profile = await publishedProfile();
    await start(profile.id, 'NB-1');
    const done = await start(profile.id, 'NB-2');
    const aborted = await start(profile.id, 'NB-3');

    await t.app.inject({
      method: 'PATCH',
      url: `/api/executions/${done.id}/items/license`,
      payload: { action: 'answer', optionId: 'no' },
    });
    const completed = await t.app.inject({
      method: 'POST',
      url: `/api/executions/${done.id}/complete`,
      payload: { acknowledgePending: true, closingNote: '' },
    });
    expect(completed.statusCode).toBe(200);
    await t.app.inject({
      method: 'POST',
      url: `/api/executions/${aborted.id}/abort`,
      payload: { reason: 'Defeito de hardware' },
    });

    const d = await getDashboard();
    expect(d).toMatchObject({
      inProgress: 1,
      completedLast7Days: 1,
      completedInWindow: 1,
      abortedInWindow: 1,
      completedWithPendingInWindow: 1,
    });
    expect(d.averageDurationMinutes).toBe(0);
    expect(d.daily.reduce((n, day) => n + day.completed + day.aborted, 0)).toBe(2);
    expect(d.byProfile).toEqual([
      {
        profileId: profile.id,
        profileName: 'Empresa X',
        inProgress: 1,
        completed: 1,
        aborted: 1,
        total: 3,
      },
    ]);
  });
});

describe('Sessão', () => {
  it('modo local sem contas: o técnico do .env é administrador com todas as permissões', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(200);
    expect(res.json<CurrentUserDto>()).toEqual({
      id: null,
      name: 'Técnico Teste',
      email: null,
      role: 'admin',
      permissions: permissionSchema.options,
      mustChangePassword: false,
      mode: 'local',
      features: { reportEmail: false },
    });
  });
});
