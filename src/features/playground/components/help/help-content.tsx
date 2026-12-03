import { Kbd } from '@/ui';
import styles from './help-content.module.css';

/** Instruções de uso do playground. */
export function HelpContent() {
  return (
    <ol className={styles.help}>
      <li>
        <b>Arraste</b> um item da paleta para o canvas para criar Producers, Exchanges, Filas e Consumers.
      </li>
      <li>
        <b>Conecte</b> arrastando da saída (direita) até a entrada (esquerda) de outro nó:
        <ul>
          <li>Producer → Exchange/Fila: destino do publish</li>
          <li>Exchange → Fila/Exchange: cria um <i>binding</i></li>
          <li>Fila → Consumer: inicia o consumo</li>
          <li>Fila (saída vermelha, embaixo) → Exchange: define a <i>dead letter exchange</i></li>
        </ul>
      </li>
      <li>
        <b>Clique</b> em um nó ou conexão para abrir o painel de detalhes. <Kbd>Delete</Kbd> / <Kbd>Backspace</Kbd> remove;
        clique no fundo do canvas para fechar o painel.
      </li>
      <li>
        Ou carregue um <b>cenário pronto</b> na barra lateral.
      </li>
    </ol>
  );
}
