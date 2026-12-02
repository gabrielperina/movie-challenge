export type Movie = {
  id: string;
  title: string;
  acceptedAnswers: string[];
  year: number;
  genre: string;
  director: string;
  clues: string[];
  frames: { label: string; description: string; tone: string }[];
};

export const movies: Movie[] = [
  {
    id: "inception",
    title: "A Origem",
    acceptedAnswers: ["a origem", "inception"],
    year: 2010,
    genre: "Ficção científica",
    director: "Christopher Nolan",
    clues: [
      "Um grupo precisa realizar uma tarefa dentro da mente de outra pessoa.",
      "O protagonista é conhecido por sua habilidade de entrar nos sonhos.",
      "O tempo funciona de maneira diferente em cada camada desse universo.",
      "Leonardo DiCaprio interpreta Dom Cobb.",
      "O título original é Inception."
    ],
    frames: [
      { label: "Fragmento 01", description: "Uma cidade parece desafiar as próprias leis da física.", tone: "violet" },
      { label: "Fragmento 02", description: "Arquitetura impossível e um cenário que se dobra.", tone: "blue" },
      { label: "Fragmento 03", description: "Um objeto pequeno pode revelar se alguém está sonhando.", tone: "gold" },
      { label: "Fragmento 04", description: "Uma equipe, um plano e várias camadas de sonho.", tone: "red" },
      { label: "Fragmento 05", description: "O limite entre sonho e realidade está cada vez menor.", tone: "silver" }
    ]
  },
  {
    id: "matrix",
    title: "Matrix",
    acceptedAnswers: ["matrix", "the matrix"],
    year: 1999,
    genre: "Ficção científica / Ação",
    director: "Lana e Lilly Wachowski",
    clues: [
      "A realidade conhecida pelos personagens não é exatamente o que parece.",
      "Um hacker recebe a oportunidade de descobrir a verdade.",
      "Duas escolhas são representadas por pílulas de cores diferentes.",
      "Keanu Reeves interpreta o personagem principal, Neo.",
      "O filme ficou famoso pelo efeito visual conhecido como bullet time."
    ],
    frames: [
      { label: "Fragmento 01", description: "Uma cidade noturna esconde algo por trás da rotina.", tone: "green" },
      { label: "Fragmento 02", description: "Códigos e sinais parecem compor o mundo.", tone: "green" },
      { label: "Fragmento 03", description: "Uma escolha pode mudar tudo o que você acredita.", tone: "red" },
      { label: "Fragmento 04", description: "Um sobretudo preto se tornou um ícone do cinema.", tone: "silver" },
      { label: "Fragmento 05", description: "A pergunta é: quanto da sua realidade é real?", tone: "green" }
    ]
  },
  {
    id: "titanic",
    title: "Titanic",
    acceptedAnswers: ["titanic"],
    year: 1997,
    genre: "Romance / Drama",
    director: "James Cameron",
    clues: [
      "Uma história de amor acontece durante uma viagem histórica.",
      "O navio da história foi considerado praticamente inafundável.",
      "Dois jovens de classes sociais diferentes se apaixonam.",
      "Leonardo DiCaprio e Kate Winslet estrelam o filme.",
      "A embarcação colide com um iceberg em sua viagem inaugural."
    ],
    frames: [
      { label: "Fragmento 01", description: "O oceano guarda uma história que atravessou gerações.", tone: "blue" },
      { label: "Fragmento 02", description: "Uma viagem luxuosa no início do século XX.", tone: "gold" },
      { label: "Fragmento 03", description: "Um romance improvável nasce em alto-mar.", tone: "rose" },
      { label: "Fragmento 04", description: "Uma joia azul tem papel importante na narrativa.", tone: "blue" },
      { label: "Fragmento 05", description: "O destino do navio mudou a história.", tone: "silver" }
    ]
  },
  {
    id: "interstellar",
    title: "Interestelar",
    acceptedAnswers: ["interestelar", "interstellar"],
    year: 2014,
    genre: "Ficção científica / Drama",
    director: "Christopher Nolan",
    clues: [
      "A humanidade precisa encontrar uma nova possibilidade de sobrevivência.",
      "Uma missão atravessa regiões desconhecidas do espaço.",
      "A relação entre pai e filha é central para a história.",
      "Matthew McConaughey interpreta Cooper.",
      "O filme explora buracos negros e a relatividade do tempo."
    ],
    frames: [
      { label: "Fragmento 01", description: "Um horizonte distante pode ser a última esperança.", tone: "gold" },
      { label: "Fragmento 02", description: "Uma jornada para além do que conhecemos.", tone: "blue" },
      { label: "Fragmento 03", description: "O tempo se torna um dos maiores desafios.", tone: "violet" },
      { label: "Fragmento 04", description: "Uma conexão resiste mesmo diante de distâncias impossíveis.", tone: "rose" },
      { label: "Fragmento 05", description: "Uma nave, um buraco negro e uma missão decisiva.", tone: "silver" }
    ]
  },
  {
    id: "parasite",
    title: "Parasita",
    acceptedAnswers: ["parasita", "parasite"],
    year: 2019,
    genre: "Suspense / Drama",
    director: "Bong Joon-ho",
    clues: [
      "Duas famílias de realidades sociais muito diferentes cruzam seus caminhos.",
      "Uma família começa a trabalhar para outra sem revelar seus vínculos.",
      "A arquitetura de uma casa é importante para a narrativa.",
      "É uma produção sul-coreana vencedora do Oscar de Melhor Filme.",
      "O título original internacional é Parasite."
    ],
    frames: [
      { label: "Fragmento 01", description: "Uma casa guarda mais do que aparenta.", tone: "green" },
      { label: "Fragmento 02", description: "Uma família tenta encontrar seu espaço.", tone: "gold" },
      { label: "Fragmento 03", description: "Diferenças sociais conduzem a tensão.", tone: "blue" },
      { label: "Fragmento 04", description: "Uma escada separa mundos distintos.", tone: "rose" },
      { label: "Fragmento 05", description: "Uma história sul-coreana que fez história no Oscar.", tone: "silver" }
    ]
  },
  {
    id: "godfather",
    title: "O Poderoso Chefão",
    acceptedAnswers: ["o poderoso chefao", "poderoso chefao", "the godfather", "godfather"],
    year: 1972,
    genre: "Crime / Drama",
    director: "Francis Ford Coppola",
    clues: [
      "Uma família poderosa tenta manter seu legado.",
      "A trama acompanha os bastidores do crime organizado.",
      "A lealdade familiar tem um preço alto.",
      "Marlon Brando interpreta Don Vito Corleone.",
      "Uma frase famosa começa com: 'Vou fazer uma oferta...'."
    ],
    frames: [
      { label: "Fragmento 01", description: "Uma família, um império e uma tradição.", tone: "gold" },
      { label: "Fragmento 02", description: "Poder e lealdade caminham lado a lado.", tone: "red" },
      { label: "Fragmento 03", description: "Uma rosa e um terno escuro compõem a atmosfera.", tone: "rose" },
      { label: "Fragmento 04", description: "A história se passa em torno da família Corleone.", tone: "silver" },
      { label: "Fragmento 05", description: "Um clássico dirigido por Francis Ford Coppola.", tone: "gold" }
    ]
  }
];