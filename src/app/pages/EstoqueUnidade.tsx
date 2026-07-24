import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import EstoqueCentral from './EstoqueCentral';
import { buscarUnidadePorSlug } from '../utils/unidadesApi';

export default function EstoqueUnidade() {
  const { slug } = useParams<{ slug: string }>();
  const slugAtual = slug ?? '';
  const [nomeUnidade, setNomeUnidade] = useState('Unidade');

  useEffect(() => {
    if (!slugAtual) return;
    buscarUnidadePorSlug(slugAtual)
      .then((unidade) => setNomeUnidade(unidade?.nome || slugAtual))
      .catch(() => setNomeUnidade(slugAtual));
  }, [slugAtual]);

  return <EstoqueCentral unidadeSlug={slugAtual} unidadeNome={nomeUnidade} />;
}
