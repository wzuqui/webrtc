import { Tunnel } from 'cloudflared';
import { networkInterfaces } from 'node:os';
import qrcode from 'qrcode-terminal';
import type { ServerWebSocket } from 'bun';

const PORTA = 5500;

interface DadosWebSocket {
  sala: string | null;
  papel: 'emissor' | 'receptor' | null;
}

type Sala = {
  emissor: ServerWebSocket<DadosWebSocket> | null;
  receptor: ServerWebSocket<DadosWebSocket> | null;
};

const salas = new Map<string, Sala>();

function obterPar(sala: Sala, papel: string): ServerWebSocket<DadosWebSocket> | null {
  return papel === 'emissor' ? sala.receptor : sala.emissor;
}

function obterIpLocal(): string {
  for (const interfaces of Object.values(networkInterfaces())) {
    if (!interfaces) {
      continue;
    }
    for (const configuracao of interfaces) {
      if (configuracao.family === 'IPv4' && !configuracao.internal) {
        return configuracao.address;
      }
    }
  }
  return 'localhost';
}

const tiposMime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
};

const ipLocal = obterIpLocal();
const pastaBase = Bun.fileURLToPath(new URL('.', import.meta.url));

function servirArquivo(pathname: string): Response | null {
  const caminho = pathname === '/' ? '/index.html' : pathname;
  const extensao = caminho.substring(caminho.lastIndexOf('.'));
  const tipo = tiposMime[extensao];
  if (!tipo) {
    return null;
  }

  const arquivo = Bun.file(pastaBase + caminho.slice(1));
  return new Response(arquivo, { headers: { 'Content-Type': tipo } });
}

Bun.serve<DadosWebSocket>({
  port: PORTA,
  hostname: '0.0.0.0',

  fetch(request, server) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const atualizado = server.upgrade(request, { data: { sala: null, papel: null } });
      if (!atualizado) {
        return new Response('Falha no upgrade WebSocket', { status: 400 });
      }
      return;
    }

    const resposta = servirArquivo(url.pathname);
    if (resposta) {
      return resposta;
    }

    return new Response('Não encontrado', { status: 404 });
  },

  websocket: {
    open(socket) {
      socket.data = { sala: null, papel: null };
    },

    message(socket, dados) {
      const texto = String(dados);
      const mensagem = JSON.parse(texto);

      if (mensagem.type === 'join') {
        const papel: string = mensagem.role;
        if (papel !== 'emissor' && papel !== 'receptor') {
          return;
        }

        socket.data.sala = mensagem.room;
        socket.data.papel = papel;

        if (!salas.has(mensagem.room)) {
          salas.set(mensagem.room, { emissor: null, receptor: null });
        }
        const sala = salas.get(mensagem.room)!;
        sala[papel] = socket;

        const par = obterPar(sala, papel);
        if (par) {
          socket.send(JSON.stringify({ type: 'peer-joined' }));
          par.send(JSON.stringify({ type: 'peer-joined' }));
        }
        return;
      }

      const { sala: idSala, papel } = socket.data;
      if (!idSala || !papel || !salas.has(idSala)) {
        return;
      }

      const sala = salas.get(idSala)!;
      const par = obterPar(sala, papel);
      if (par) {
        par.send(texto);
      }
    },

    close(socket) {
      const { sala: idSala, papel } = socket.data;
      if (!idSala || !papel || !salas.has(idSala)) {
        return;
      }

      const sala = salas.get(idSala)!;
      if (sala[papel] === socket) {
        sala[papel] = null;
      }

      const par = obterPar(sala, papel);
      if (par) {
        par.send(JSON.stringify({ type: 'peer-left' }));
      }

      if (!sala.emissor && !sala.receptor) {
        salas.delete(idSala);
      }
    },
  },
});

console.log('Servidor rodando em:');
console.log(`  Local:  http://localhost:${PORTA}`);
console.log(`  Rede:   http://${ipLocal}:${PORTA}`);

const tunel = Tunnel.quick(`http://localhost:${PORTA}`);
tunel.on('url', url => {
  console.log(`  Tunnel: ${url}\n`);
  qrcode.generate(url, { small: true }, (codigoQr: string) => console.log(codigoQr));
});
process.on('SIGINT', () => {
  tunel.stop();
  process.exit();
});
