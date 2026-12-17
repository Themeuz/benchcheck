import { describe, expect, it } from 'vitest';
import { commandShells, searchCommands, splitFill } from './catalog';

const all = commandShells.flatMap((s) => s.topics.flatMap((t) => t.commands));

describe('catálogo de comandos', () => {
  it('segue a hierarquia PowerShell e CMD, cada um com os três temas', () => {
    expect(commandShells.map((s) => [s.label, s.topics.map((t) => t.label)])).toEqual([
      ['PowerShell', ['Diagnóstico', 'Active Directory', 'Redes']],
      ['CMD', ['Diagnóstico', 'Active Directory', 'Redes']],
    ]);
  });

  it('não repete comando no mesmo tema e todo valor a trocar existe no comando', () => {
    for (const t of commandShells.flatMap((s) => s.topics))
      expect(new Set(t.commands.map((c) => c.command)).size).toBe(t.commands.length);
    for (const c of all) for (const f of c.fill ?? []) expect(c.command).toContain(f);
  });

  it('busca sem diferenciar acentos, em todos os temas', () => {
    const found = searchCommands('relacao confianca');
    expect(found.map((g) => g.shell.label)).toEqual(['PowerShell', 'CMD']);
    expect(searchCommands('cmd dns')[0]!.topic.label).toBe('Redes');
    expect(searchCommands('   ')).toEqual([]);
    expect(searchCommands('xyz-inexistente')).toEqual([]);
  });

  it('marca os valores a trocar sem alterar o texto do comando', () => {
    for (const c of all)
      expect(
        splitFill(c)
          .map((p) => p.text)
          .join(''),
      ).toBe(c.command);
    expect(splitFill({ title: '', command: 'ping DESTINO', fill: ['DESTINO'] })).toEqual([
      { text: 'ping ', fill: false },
      { text: 'DESTINO', fill: true },
    ]);
  });
});
