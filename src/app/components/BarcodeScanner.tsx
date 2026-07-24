import { useState, useRef } from 'react';
import { ProdutoLeitura, Emitente } from '../types/nfe';
import { fetchSupabaseJson } from '../utils/supabaseResilience';
import { parseNfeXml } from '../utils/nfeXmlParser';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface BarcodeScannerProps {
  onProdutoEncontrado: (produto: ProdutoLeitura) => void;
  onVariosProdutosEncontrados: (produtos: ProdutoLeitura[], emitente?: Emitente) => void;
}

export default function BarcodeScanner({ onProdutoEncontrado, onVariosProdutosEncontrados }: BarcodeScannerProps) {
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

  return (
    <div className="space-y-4">
      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
        <p className="text-sm text-blue-800">
          📄 Importe a NF-e pelo arquivo XML ou consulte pela chave de acesso.
        </p>
      </div>

      <div className="bg-white border border-[#E5E8F0] rounded-xl p-4">
        <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
          <div className="flex-1">
            <label className="block text-sm font-medium text-gray-700 mb-1">Chave de acesso da NF-e</label>
            <input
              type="text"
              value={chaveAcesso}
              onChange={(e) => setChaveAcesso(e.target.value.replace(/\D/g, '').slice(0, 44))}
              placeholder="Digite os 44 dígitos da chave"
              className="w-full px-4 py-2.5 bg-[#F5F7FB] border border-[#E5E8F0] rounded-xl text-sm font-mono focus:ring-2 focus:ring-[#4169E1]/30 focus:border-[#4169E1] outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConsultarPorChave}
                disabled={consultandoChave || carregando}
                className="px-4 py-2.5 rounded-xl bg-[#4169E1] hover:bg-[#3558C8] disabled:bg-[#D0D5DD] text-white text-sm font-medium transition"
              >
                {consultandoChave ? 'Consultando...' : 'Buscar XML pela chave'}
              </button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Ajuda sobre buscar XML pela chave"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D7DCEC] bg-white text-gray-600 hover:bg-[#F8FAFC] transition"
                  >
                    ?
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-[280px]">
                  Digite a chave de 44 dígitos e clique em Buscar. Se der erro/limite de consulta, use o ConsultaDanfe e importe o XML manualmente.
                </TooltipContent>
              </Tooltip>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void abrirConsultaDanfe()}
                disabled={consultandoChave || carregando}
                className="px-4 py-2.5 rounded-xl border border-[#C7D2FE] bg-[#EEF2FF] text-sm font-medium text-[#3558C8] hover:bg-[#E0E7FF] disabled:opacity-60 transition"
              >
                Abrir ConsultaDanfe
              </button>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    aria-label="Ajuda sobre ConsultaDanfe"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#D7DCEC] bg-white text-gray-600 hover:bg-[#F8FAFC] transition"
                  >
                    ?
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-[280px]">
                  Abra o site, cole a chave, gere/baixe o XML. Depois volte aqui e importe o arquivo XML.
                </TooltipContent>
              </Tooltip>
            </div>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          O XML retornado pela API terceirizada entra no mesmo fluxo de importação já usado no estoque.
        </p>
      </div>

      <div className="border-2 border-dashed border-[#E5E8F0] rounded-xl p-8 text-center bg-[#F5F7FB]">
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
          className="cursor-pointer flex flex-col items-center gap-4"
        >
          <div className="w-16 h-16 bg-[#EEF2FF] rounded-full flex items-center justify-center">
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
    </div>
  );
}
