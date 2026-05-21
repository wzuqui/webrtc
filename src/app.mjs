const $ = id => document.getElementById(id);
const configuracaoIce = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

let websocket, conexao, streamLocal, papel;

function definirStatus(texto, classe = '') {
  const elemento = $('status');
  elemento.textContent = texto;
  elemento.className = 'status ' + classe;
}

function urlWebSocket() {
  const protocolo = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocolo}://${location.host}/ws`;
}

function conectar(papelSelecionado) {
  papel = papelSelecionado;
  $('btnCompartilhar').disabled = true;
  $('btnAssistir').disabled = true;
  const sala = $('entradaSala').value.trim() || 'sala1';

  websocket = new WebSocket(urlWebSocket());

  websocket.onopen = () => {
    websocket.send(JSON.stringify({ type: 'join', room: sala, role: papel }));
    definirStatus('Conectado. Aguardando par...', 'waiting');
  };

  websocket.onmessage = async evento => {
    const mensagem = JSON.parse(evento.data);

    if (mensagem.type === 'peer-joined') {
      if (papel === 'emissor') {
        iniciarEnvio();
      }
      return;
    }

    if (mensagem.type === 'peer-left') {
      definirStatus('Par desconectou', 'error');
      limpar(false);
      return;
    }

    if (mensagem.type === 'offer') {
      await criarConexao();
      await conexao.setRemoteDescription(mensagem.sdp);
      const resposta = await conexao.createAnswer();
      await conexao.setLocalDescription(resposta);
      websocket.send(JSON.stringify({ type: 'answer', sdp: conexao.localDescription }));
    }

    if (mensagem.type === 'answer') {
      await conexao.setRemoteDescription(mensagem.sdp);
    }

    if (mensagem.type === 'ice') {
      if (conexao) {
        await conexao.addIceCandidate(mensagem.candidate);
      }
    }
  };

  websocket.onclose = () => definirStatus('Desconectado', 'error');
  websocket.onerror = () => definirStatus('Erro de conexão', 'error');
}

async function criarConexao() {
  if (conexao) {
    conexao.close();
  }
  conexao = new RTCPeerConnection(configuracaoIce);

  conexao.onicecandidate = evento => {
    if (evento.candidate) {
      websocket.send(JSON.stringify({ type: 'ice', candidate: evento.candidate }));
    }
  };

  conexao.ontrack = evento => {
    $('videoRemoto').srcObject = evento.streams[0];
    $('containerVideo').style.display = 'block';
    definirStatus('Recebendo tela!', 'connected');
  };

  conexao.onconnectionstatechange = () => {
    if (conexao.connectionState === 'disconnected' || conexao.connectionState === 'failed') {
      definirStatus('Conexão perdida', 'error');
    }
  };
}

async function iniciarEnvio() {
  try {
    streamLocal = await navigator.mediaDevices.getDisplayMedia({
      video: { cursor: 'always' },
      audio: true,
    });
  } catch {
    definirStatus('Compartilhamento cancelado', 'error');
    return;
  }

  streamLocal.getVideoTracks()[0].onended = () => limpar(true);

  await criarConexao();
  streamLocal.getTracks().forEach(faixa => conexao.addTrack(faixa, streamLocal));

  const oferta = await conexao.createOffer();
  await conexao.setLocalDescription(oferta);
  websocket.send(JSON.stringify({ type: 'offer', sdp: conexao.localDescription }));

  definirStatus('Compartilhando tela!', 'connected');
  $('tela-inicial').style.display = 'none';
  $('btnParar').style.display = 'block';
}

function limpar(fecharWebSocket) {
  if (streamLocal) {
    streamLocal.getTracks().forEach(faixa => faixa.stop());
    streamLocal = null;
  }
  if (conexao) {
    conexao.close();
    conexao = null;
  }
  if (fecharWebSocket && websocket) {
    websocket.close();
    websocket = null;
  }

  $('videoRemoto').srcObject = null;
  $('containerVideo').style.display = 'none';
  $('btnParar').style.display = 'none';
  $('tela-inicial').style.display = 'flex';
  $('btnCompartilhar').disabled = false;
  $('btnAssistir').disabled = false;
}

$('btnCompartilhar').onclick = () => {
  conectar('emissor');
};

$('btnAssistir').onclick = () => {
  conectar('receptor');
  $('containerVideo').style.display = 'block';
  $('tela-inicial').style.display = 'none';
  $('btnParar').style.display = 'block';
};

$('btnParar').onclick = () => limpar(true);

$('btnTelaCheia').onclick = () => {
  const video = $('videoRemoto');
  const container = $('containerVideo');
  if (video.webkitEnterFullscreen) {
    video.webkitEnterFullscreen();
  } else if (container.requestFullscreen) {
    container.requestFullscreen();
  } else if (container.webkitRequestFullscreen) {
    container.webkitRequestFullscreen();
  }
};

(function renderizarQrCode() {
  const endereco = location.href;
  const gerador = qrcode(0, 'M');
  gerador.addData(endereco);
  gerador.make();

  const canvas = $('qrcode');
  const tamanho = 220;
  const modulos = gerador.getModuleCount();
  const tamanhoCelula = Math.floor(tamanho / modulos);
  const tamanhoReal = tamanhoCelula * modulos;
  canvas.width = tamanhoReal;
  canvas.height = tamanhoReal;

  const contexto = canvas.getContext('2d');
  contexto.fillStyle = '#ffffff';
  contexto.fillRect(0, 0, tamanhoReal, tamanhoReal);
  contexto.fillStyle = '#000000';

  for (let linha = 0; linha < modulos; linha++) {
    for (let coluna = 0; coluna < modulos; coluna++) {
      if (gerador.isDark(linha, coluna)) {
        contexto.fillRect(coluna * tamanhoCelula, linha * tamanhoCelula, tamanhoCelula, tamanhoCelula);
      }
    }
  }

  $('labelQr').textContent = endereco;
})();
