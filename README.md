# PubChem2STL

**PubChem2STL** é um projeto open source que transforma estruturas de pequenas moléculas em modelos tridimensionais prontos para impressão 3D.

O software utiliza estruturas moleculares disponíveis no banco de dados público [PubChem](https://pubchem.ncbi.nlm.nih.gov/) e as converte para o formato STL, compatível com impressoras 3D convencionais.

## 🚀 Executar localmente

### Pré-requisitos

- [Node.js](https://nodejs.org/) instalado (versão LTS recomendada).
- npm (incluído na instalação do Node.js).
- Conexão com a internet para consultar os dados do PubChem.

### 1. Clonar o repositório

Abra o PowerShell ou terminal e execute:

```powershell
git clone https://github.com/Dougbioinf/pubchem2stl.git
```

### 2. Acessar a pasta do projeto

```powershell
cd pubchem2stl
```

### 3. Instalar as dependências

Execute os comandos abaixo:

```powershell
npm install -D esbuild@^0.28.0 --legacy-peer-deps
```

Em seguida:

```powershell
npm install --legacy-peer-deps
```

**Importante:** Os parâmetros `--legacy-peer-deps` são utilizados para contornar conflitos entre dependências durante a instalação.

### 4. Iniciar a aplicação

```powershell
npm run dev
```

### 5. Acessar no navegador

Após iniciar o servidor, o terminal exibirá o endereço local da aplicação.

Normalmente, o endereço será:

[http://localhost:5173](http://localhost:5173)

Abra o endereço no navegador para utilizar o PubChem2STL.

### 6. Encerrar a aplicação

Para interromper a execução, volte ao terminal e pressione:

`Ctrl + C`

---

## &#x20;Fonte de dados

Os dados das estruturas moleculares são obtidos por meio do [PubChem](https://pubchem.ncbi.nlm.nih.gov/), banco de dados público mantido pelo National Center for Biotechnology Information (NCBI).

## &#x20;Objetivo do projeto

Democratizar o acesso à representação tridimensional de estruturas moleculares, aproximando a bioinformática, a química e a fabricação digital por meio da impressão 3D
