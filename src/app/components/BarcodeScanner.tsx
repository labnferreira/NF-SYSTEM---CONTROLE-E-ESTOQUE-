import { useState, useRef } from 'react';
import { ProdutoLeitura, Emitente } from '../types/nfe';
import { fetchSupabaseJson } from '../utils/supabaseResilience';
import { parseNfeXml } from '../utils/nfeXmlParser';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface BarcodeScannerProps {
  onProdutoEncontrado: (produto: ProdutoLeitura) => void;
  onVariosProdutosEncontrados: (produtos: ProdutoLeitura[], emitente?: Emitente) => void;
  layoutMode?: 'upload-only' | 'chave-only' | 'full';
}

export default function BarcodeScanner({ onProdutoEncontrado, onVariosProdutosEncontrados, layoutMode = 'full' }: BarcodeScannerProps) {
  const [carregando, setCarregando] = useState(false);
  const [consultandoChave, setConsultandoChave] = useState(false);
  const [chaveAcesso, setChaveAcesso] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsearXML = async (textoXML: string) => {
    try {
      const { produtos, emitente } = parseNfeXml(textoXML);
      if (produtos.length === 0) {
        alert('Nenhum produto encontrado no XML.');
        return;
      }
      onVariosProdutosEncontrados(produtos, emitente);
    } catch (err) {
      alert('Erro ao ler o XML da NF-e.');
    }
  };

  const handleConsultarPorChave = async () => {
    const chave = String(chaveAcesso || '').replace(/\D/g, '');
    if (chave.length !== 44) {
      alert('Informe uma chave de acesso válida com 44 dígitos.');
      return;
    }

    setConsultandoChave(true);
    try {
      const { data } = await fetchSupabaseJson<{ xml?: string }>('/nfe/xml-por-chave', {
        method: 'POST',
        body: JSON.stringify({ chaveAcesso: chave }),
      });
      const xml = String(data?.xml || '').trim();
      if (!xml) throw new Error('A API retornou a consulta, mas sem o XML da NF-e.');
      await parsearXML(xml);
      setChaveAcesso('');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Não foi possível consultar a NF-e pela chave de acesso.');
    } finally {
      setConsultandoChave(false);
    }
  };

  const abrirConsultaDanfe = async () => {
    const chave = String(chaveAcesso || '').replace(/\D/g, '');
    if (chave.length !== 44) {
      window.open('https://consultadanfe.com/', '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      await navigator.clipboard.writeText(chave);
    } catch {
      //
    }
    window.open('https://consultadanfe.com/', '_blank', 'noopener,noreferrer');
    alert('Chave copiada. Cole no ConsultaDanfe para gerar e baixar o XML, depois importe aqui.');
  };

  const handleArquivoSelecionado = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0];
    if (arquivo) {
      if (!arquivo.name.toLowerCase().endsWith('.xml')) {
        alert('Por favor, selecione um arquivo XML.');
        return;
      }
      setCarregando(true);
      try {
        const textoXML = await arquivo.text();
        await parsearXML(textoXML);
      } catch (err) {
        console.error('Erro ao ler arquivo:', err);
        alert('Erro ao ler o arquivo XML.');
      } finally {
        setCarregando(false);
      }
    }
  };

  const formatarChaveAcesso = (valor: string) => {
    const apenasDigitos = String(valor || '').replace(/\D/g, '').slice(0, 44);
    return apenasDigitos.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const handleChaveAcessoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setChaveAcesso(formatarChaveAcesso(e.target.value));
  };

  return (
    <div className="space-y-4 h-full">
      {layoutMode === 'full' && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
          <p className="text-sm text-blue-800">
            📄 Importe a NF-e pelo arquivo XML ou consulte pela chave de acesso.
          </p>
        </div>
      )}

      {(layoutMode === 'full' || layoutMode === 'chave-only') && (
        <div className="bg-white border border-[#E5E8F0] rounded-xl p-4 sm:p-5 h-full">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <h4 className="text-sm font-semibold text-gray-900">Buscar por chave de acesso</h4>
              <p className="text-xs text-gray-500 mt-1">Digite a chave de acesso da NF-e (44 dígitos)</p>
            </div>
          </div>
          <div className="flex flex-col gap-2.5 items-stretch w-full">
            <input
              type="text"
              value={formatarChaveAcesso(chaveAcesso)}
              onChange={handleChaveAcessoChange}
              placeholder="0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000"
              className="w-full px-4 py-3 bg-[#F5F7FB] border border-[#C7D2FE] rounded-2xl text-sm font-mono tracking-widest focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
            />
            <button
              type="button"
              onClick={handleConsultarPorChave}
              disabled={consultandoChave || carregando}
              className="w-full px-5 py-3 rounded-2xl bg-[#4169E1] hover:bg-[#3558C8] disabled:bg-[#D0D5DD] text-white text-sm font-semibold transition flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {consultandoChave ? 'Buscando...' : 'Buscar XML'}
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void abrirConsultaDanfe()}
              disabled={consultandoChave || carregando}
              className="px-4 py-2.5 rounded-2xl border border-[#C7D2FE] bg-[#EEF2FF] text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] disabled:opacity-60 transition flex items-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
              Abrir Constitutende
            </button>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-label="Ajuda sobre Abrir Constitutende"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-[#D7DCEC] bg-white text-gray-600 hover:bg-[#F8FAFC] transition"
                >
                  ?
                </button>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={6} className="max-w-[280px]">
                Abra o Constitutende, cole a chave de acesso, gere e baixe o XML da NF-e. Depois volte aqui e importe o arquivo no card à esquerda.
              </TooltipContent>
            </Tooltip>
          </div>
        </div>
      )}

      {(layoutMode === 'full' || layoutMode === 'upload-only') && (
        <div className="border-2 border-dashed border-[#E5E8F0] rounded-xl p-6 sm:p-8 text-center bg-[#F5F7FB] h-full flex flex-col items-center justify-center">
          <input
            type="file"
            accept=".xml"
            ref={fileInputRef}
            onChange={handleArquivoSelecionado}
            className="hidden"
          />
          <label
            htmlFor="file-upload"
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer flex flex-col items-center gap-4 w-full"
          >
            <div className="w-16 h-16 bg-[#EEF2FF] rounded-full flex items-center justify-center shrink-0">
              <svg className="w-8 h-8 text-[#4169E1]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
            </div>
            <div>
              <p className="font-semibold text-gray-800 text-lg">
                {carregando ? 'Carregando arquivo...' : 'Selecione o arquivo XML'}
              </p>
              <p className="text-sm text-gray-500 mt-2">
                Clique para selecionar o arquivo .xml da NF-e
              </p>
            </div>
          </label>
        </div>
      )}
    </div>
  );
}
