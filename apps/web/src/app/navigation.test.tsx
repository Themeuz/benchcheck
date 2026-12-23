import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Breadcrumbs } from '../shared/ui/Breadcrumbs';
import { CtaBand } from '../shared/ui/CtaBand';
import { NotFoundPage } from './NotFoundPage';

const render = (node: React.ReactNode, path = '/') =>
  renderToStaticMarkup(<MemoryRouter initialEntries={[path]}>{node}</MemoryRouter>);

describe('Breadcrumbs', () => {
  it('liga os níveis anteriores e marca a página atual sem link', () => {
    const html = render(
      <Breadcrumbs items={[{ label: 'Atendimentos', to: '/executions' }, { label: 'PC-01' }]} />,
    );
    expect(html).toContain('href="/executions"');
    expect(html).toMatch(/<span aria-current="page"[^>]*>PC-01<\/span>/);
    expect(html).not.toContain('href="undefined"');
  });
});

describe('CtaBand', () => {
  it('mostra a ação e os links internos', () => {
    const html = render(
      <CtaBand
        title="Próxima"
        description="Texto"
        actions={<button>Ir</button>}
        links={[{ label: 'Perfis', to: '/profiles' }]}
      />,
    );
    expect(html).toContain('<button>Ir</button>');
    expect(html).toContain('href="/profiles"');
  });
});

describe('NotFoundPage', () => {
  it('mostra o endereço pedido e atalhos para as áreas principais', () => {
    const html = render(<NotFoundPage />, '/nao-existe');
    expect(html).toContain('Página não encontrada');
    expect(html).toContain('/nao-existe');
    for (const to of ['/', '/executions/new', '/executions', '/profiles', '/commands'])
      expect(html).toContain(`href="${to}"`);
    expect(html).not.toMatch(/<img|https?:\/\//);
  });

  it('escapa o endereço em vez de interpretar HTML', () => {
    const html = render(<NotFoundPage />, '/<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
  });
});
