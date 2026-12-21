## ⚠️ Aviso de Segurança | Security Notice

### 🇧🇷 Português

O Windows Defender e alguns antivírus, especialmente o **Kaspersky**, podem identificar o instalador (`Setup.exe`) como uma possível ameaça ou vírus.

Isso pode ocorrer porque o instalador ainda não possui um certificado de assinatura digital (Code Signing Certificate) reconhecido. Por esse motivo, alguns sistemas de segurança podem classificá-lo como desconhecido ou potencialmente suspeito.

**Importante:** Esse alerta pode estar relacionado à ausência de certificação digital, e não necessariamente à presença de código malicioso. No entanto, essa explicação não garante, por si só, que o arquivo seja seguro.

Estou ciente desse comportamento e pretendo buscar uma solução para obter uma assinatura digital reconhecida nas próximas versões do projeto.

### 🇺🇸 English

Windows Defender and some antivirus software, especially **Kaspersky**, may flag the installer (`Setup.exe`) as a potential threat or virus.

This may happen because the installer does not currently have a recognized digital code-signing certificate. As a result, some security systems may classify it as unknown or potentially suspicious.

**Important:** This warning may be related to the lack of a digital certificate and does not necessarily indicate the presence of malicious code. However, this explanation alone does not guarantee that the file is safe.

I am aware of this behavior and intend to look into obtaining a recognized digital signature for future releases.

# RepoRadar

**See what is happening inside any public GitHub repository, with a local AI assessment.**

RepoRadar combines public repository signals—recent commits, languages, stars, issues, license, and README—with a language model running on your own computer. It is a small, open-source project built to make exploring open source easier.

> GitHub metadata is public. Repository content and metadata are sent to GitHub's public API; AI prompts go to your local Ollama server. When public comparison is enabled, up to three short source-code excerpts are sent to Sourcegraph's public code-search index. The comparison can be turned off in the interface. RepoRadar does not use a cloud AI API or store analysis data.

## Features

- Repository activity and adoption snapshot
- Recent commit list, top languages, topics, and license
- Full scan of every file in the public default-branch snapshot
- Text files are sent to local AI in context-sized chunks; progress and per-file coverage are shown
- Supported images are reviewed with the local model's vision capability; other binary assets are catalogued with hashes and printable strings
- AI summary with evidence and explicit unknowns
- Deterministic repository map with stack manifests, likely test paths, CI signals, and top-level areas
- Local code-pattern review with exact file/line evidence and direct links to GitHub source
- Downloadable Markdown engineering review for a portfolio or interview discussion
- Optional search for similar code in public repositories, with links to matching source
- AI-proposed line-anchored edits displayed as a red/green diff; proposals are never applied automatically
- Local inference through Ollama; no API key or hosting bill
- No Python dependencies: uses the standard library
- Interface em português, inglês e espanhol, com idioma salvo
- Escolha qualquer modelo instalado ou informe um nome para baixar outro pelo Ollama
- Interface responsiva; funciona em Windows, macOS e Linux

## Quick start

### 1. Install Ollama and download a model

Install [Ollama](https://ollama.com/download), then open PowerShell or a terminal:

```powershell
ollama pull gpt-oss:20b
ollama pull qwen3.5:9b
```

The default analysis model is OpenAI gpt-oss:20b, an open-weight reasoning model distributed by Ollama at about 14 GB. It is text-only; RepoRadar uses Qwen 3.5 9B for repository images. This setup is a demanding local run on a 16 GB RAM / 8 GB VRAM computer and may be slow because some work can fall back to system memory. Install the latest Ollama version before pulling gpt-oss. If it runs out of memory, select a smaller text model from the model picker.

```powershell
ollama pull qwen3.5:4b
```

Close GPU-heavy apps before using 9B. The 4B package is around 3.3–4.0 GB; `qwen3.5:2b` is a lighter alternative. Model sizes are package sizes, not a guarantee of exact VRAM use; actual memory depends on context and runtime. Choose the report language in the interface (Portuguese is selected by default). The app interface and AI review support Portuguese, English, and Spanish. The selected interface language is saved.

### 2. Start RepoRadar

With Python 3.10 or newer installed, run from this folder:

```powershell
python app.py
```

Open [http://127.0.0.1:8000](http://127.0.0.1:8000) and paste a public GitHub repository URL. Ollama normally runs in the background after installation. RepoRadar binds only to localhost, so it is available on your computer and is not exposed to your network.

To use a different installed model, choose it in the interface. Or set a default before starting:

```powershell
$env:OLLAMA_MODEL = "gpt-oss:20b"
python app.py
```

If Ollama runs at a non-default address, set `OLLAMA_HOST`, for example `$env:OLLAMA_HOST = "http://127.0.0.1:11434"`.

## What the signals mean

RepoRadar analyzes the complete downloadable snapshot of the public repository's default branch. Each text file is sent to Ollama in small chunks, and the findings are consolidated for the final report. Supported images are submitted to Qwen 3.5 9B's vision input; gpt-oss:20b is text-only. Other binary files are catalogued by path, size, SHA-256, and printable strings; arbitrary binary formats cannot be interpreted as source by a text model. LFS objects and submodule contents that are not embedded in GitHub's source archive are outside the snapshot. The download and expanded archive limits are 2 GB and 4 GB.

Stars and forks are adoption signals, not proof of quality. The “open issues” count includes issues and pull requests as GitHub reports it. A recent push date alone cannot establish maintenance quality. RepoRadar is a source review aid, not a formal security audit or a guarantee that the model catches every defect.

Public, unauthenticated GitHub API requests have a rate limit. If you receive HTTP 403, wait and retry later. Private repositories are not supported.

## Stack

- Python standard library (`http.server`, `urllib`)
- HTML, CSS, and vanilla JavaScript
- GitHub REST API
- Ollama local chat API

## Contributing

Issues and pull requests are welcome. Keep analyses evidence-based, make local data flow clear, and avoid presenting activity metrics as a quality or security score.

## License

MIT. See [LICENSE](LICENSE).

---

<details>
<summary>Português</summary>

### Sobre

O RepoRadar baixa o snapshot público da branch padrão e envia cada arquivo de texto ao Ollama em partes pequenas, consolidando os resultados. Imagens compatíveis também são analisadas pelo modelo visual; outros binários entram no inventário com tamanho, hash e strings legíveis. Objetos Git LFS e conteúdo de submódulos que não venham no arquivo de código do GitHub ficam fora do snapshot. Há limites de 2 GB para o download e 4 GB para o conteúdo descompactado.

### Início rápido no Windows

1. Instale/atualize o [Ollama](https://ollama.com/download) e execute `ollama pull gpt-oss:20b` e `ollama pull qwen3.5:9b` no PowerShell.
2. Com Python 3.10 ou superior, abra esta pasta no terminal e execute `python app.py`.
3. Acesse [http://127.0.0.1:8000](http://127.0.0.1:8000) e informe a URL de um repositório público.

O modelo padrão de análise é `gpt-oss:20b`, um modelo aberto de raciocínio distribuído pelo Ollama com cerca de 14 GB. É uma execução exigente para um PC com 16 GB de RAM e GPU de 8 GB; pode ficar lenta e usar memória compartilhada. Ele analisa texto. Para imagens, o RepoRadar usa `qwen3.5:9b`, que precisa estar instalado. Se faltar memória, selecione um modelo de texto menor na interface. O idioma da análise pode ser escolhido e começa em português.

O RepoRadar roda localmente. Com a comparacao publica ativada, ate tres trechos curtos sao enviados ao indice publico do Sourcegraph; essa opcao pode ser desativada na interface. A analise nao substitui uma auditoria formal de seguranca.

</details>

O relatorio de engenharia traz o mapa do repositorio, evidencias com caminho e linha, sugestoes em diff vermelho/verde e comparacoes com codigo publico. Os achados sao pistas para revisao humana, e as sugestoes nunca sao aplicadas automaticamente.

## Aplicativo desktop

O projeto agora inclui uma base desktop Tauri 2 multiplataforma. O frontend compartilhado usa o WebView nativo (WebView2 no Windows, WKWebView no macOS e WebKitGTK no Linux). Rust fornece as operacoes locais e o backend Python e empacotado como sidecar PyInstaller, sem exigir Python na maquina de quem instala.

### Estrutura desktop

- `static/`: interface do RepoRadar, compilada pelo Vite.
- `src-tauri/`: aplicacao Tauri, comandos Rust, permissao do sidecar e formatos de instalador.
- `scripts/build_backend.py`: empacota o servidor Python para a arquitetura da maquina de build.
- `.github/workflows/release.yml`: gera releases draft no Windows, Ubuntu, macOS Apple Silicon e macOS Intel.

### Desenvolvimento e builds locais

Instale Node.js 22+, Rust stable e os pre-requisitos Tauri 2 da plataforma. Linux tambem precisa dos pacotes WebKitGTK 4.1 e GTK de desenvolvimento. Depois execute:

```sh
npm ci
python -m pip install pyinstaller
```

Gere o sidecar correspondente a arquitetura local, usando o host indicado por `rustc -vV`, e inicie o app:

```sh
python scripts/build_backend.py --target-triple <rust-host-triple>
npm run tauri dev
```

Para gerar o instalador NSIS do Windows e copiá-lo para `release/RepoRadar-1.0.0-Setup.exe`, abra o Developer PowerShell do Visual Studio e execute `npm run build:windows`. O comando `npm run tauri build` gera os pacotes na estrutura `src-tauri/target/release/bundle`. O workflow de release monta cada artefato em um runner nativo. O AppImage para Linux requer bibliotecas WebKitGTK compatíveis com a distribuição de destino.

### Instalacao do Ollama e limites atuais

No inicio, o launcher tenta iniciar o servico local do Ollama se ele ja estiver instalado. Ele pede consentimento antes de abrir uma instalacao ou baixar modelos. No Windows, baixa o instalador oficial por HTTPS, valida a assinatura Authenticode e abre o instalador, que controla a elevacao de privilegios. No macOS e Linux, abre a pagina oficial e deixa a instalacao a cargo do pacote oficial; no Linux, isso evita executar um script remoto com privilegios. Nessas plataformas, o Ollama deve ser instalado separadamente antes de baixar modelos. O progresso do pull e exibido; o Ollama retoma partes ja baixadas quando o mesmo pull e iniciado novamente. O cancelamento explicito do pull ainda nao esta implementado.

O diagnostico atualmente reporta SO, arquitetura, RAM, CPU, espaco livre e GPU NVIDIA detectada via `nvidia-smi`. Outras GPUs podem nao ser identificadas, embora o Ollama ainda possa utiliza-las. O launcher consulta a release mais recente no GitHub e oferece um link para atualizar manualmente; atualizacao silenciosa ainda nao esta ligada. Assinatura/notarizacao e o primeiro release publico dependem de certificados guardados como secrets do repositorio; os builds do workflow sao releases em rascunho. No macOS, a versao atual do Ollama exige Sonoma (14) ou posterior; Intel executa apenas em CPU.

Para assinar os releases, configure os secrets `WINDOWS_CERTIFICATE` e `WINDOWS_CERTIFICATE_PASSWORD`, e no macOS `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` e `APPLE_TEAM_ID`. Sem esses secrets, os artefatos continuam sem assinatura de distribuicao/notarizacao.

No Windows, instale tambem o Visual Studio C++ Build Tools e WebView2 Runtime para compilar. No macOS, use Xcode Command Line Tools. Referencias oficiais: [pre-requisitos Tauri](https://v2.tauri.app/start/prerequisites/), [distribuicao Tauri](https://v2.tauri.app/distribute/), [requisitos do Ollama para macOS](https://github.com/ollama/ollama/blob/main/docs/macos.md) e [instalacao manual do Ollama no Linux](https://github.com/ollama/ollama/blob/main/docs/linux.md).
