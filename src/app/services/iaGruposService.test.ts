import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sugerirGruposParaItens,
  enviarFeedbackGrupos,
  checarDuplicidadeGrupo,
} from './iaGruposService';
import * as supabaseResilience from '../utils/supabaseResilience';

vi.mock('../utils/supabaseResilience', () => ({
  fetchSupabaseJson: vi.fn(),
}));

describe('iaGruposService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('retorna lista vazia imediatamente se não houver itens para sugerir', async () => {
    const res = await sugerirGruposParaItens([]);
    expect(res.sucesso).toBe(true);
    expect(res.itens).toHaveLength(0);
    expect(supabaseResilience.fetchSupabaseJson).not.toHaveBeenCalled();
  });

  it('chama /estoque/grupos/sugerir e retorna sugestões estruturadas', async () => {
    const mockResposta = {
      sucesso: true,
      itens: [
        {
          idx: 0,
          grupoId: 'grupo-padrao-agulha-23g',
          nomeGrupo: 'Agulha 23G',
          confianca: 0.95,
          faixa: 'auto',
          camada: 'lexical',
          top3: [],
          justificativa: 'Calibre 23G compatível',
        },
      ],
    };

    vi.mocked(supabaseResilience.fetchSupabaseJson).mockResolvedValueOnce({
      data: mockResposta,
    } as any);

    const res = await sugerirGruposParaItens([
      { idx: 0, xProd: 'AGULHA HIP 25X0.6 23GX1 C/100 MEDIX' },
    ]);

    expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
      '/estoque/grupos/sugerir',
      expect.objectContaining({ method: 'POST' }),
      expect.anything()
    );
    expect(res.sucesso).toBe(true);
    expect(res.itens[0].grupoId).toBe('grupo-padrao-agulha-23g');
    expect(res.itens[0].faixa).toBe('auto');
  });

  it('enviarFeedbackGrupos envia decisões do usuário com sucesso', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockResolvedValueOnce({
      data: { sucesso: true },
    } as any);

    const sucesso = await enviarFeedbackGrupos([
      {
        xProd: 'AGULHA HIP 23G',
        grupoIdEscolhido: 'grupo-padrao-agulha-23g',
      },
    ]);

    expect(sucesso).toBe(true);
    expect(supabaseResilience.fetchSupabaseJson).toHaveBeenCalledWith(
      '/estoque/grupos/feedback',
      expect.anything(),
      expect.anything()
    );
  });

  it('checarDuplicidadeGrupo retorna similaridade se houver grupo existente', async () => {
    vi.mocked(supabaseResilience.fetchSupabaseJson).mockResolvedValueOnce({
      data: {
        temSimilar: true,
        similaridade: 88,
        grupoSimilar: { id: 'grupo-padrao-seringa-5-ml', nome: 'Seringa 5 ml' },
      },
    } as any);

    const res = await checarDuplicidadeGrupo('Seringa 5ml Descartavel');
    expect(res.temSimilar).toBe(true);
    expect(res.similaridade).toBe(88);
    expect(res.grupoSimilar?.nome).toBe('Seringa 5 ml');
  });
});
