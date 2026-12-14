import { HEROES } from './reglages.js'; // (étape 258 : le personnage de chaque équipe)
// Les Dieu-rois d'Abondance (étape 190) : une courte description de chacun, tirée de la Bible de Geecher.
// Affichée au survol du portrait de son équipe (panneau des joueurs, en partie).

/** Étape 211 : les Dieu-reines (voix féminine du didacticiel) ; les autres sont des Dieu-rois (voix masculine). */
export const DIEU_REINES = new Set(Object.values(HEROES).filter((h) => h.queen).map((h) => h.name)); // (étape 258 : d'après HEROES)

export const DIEU_ROIS = {
  Valérion: "Le Protecteur.\nPassif : pendant l'Abondance, ses bâtiments regagnent 5 PV/s, sauf s'ils sont attaqués.\nActif : Bouclier.", // (étape 449 ; étape 451 : bref)
  Thibalde: "Le conquérant soupçonneux. Juste au sens noble, mais anxieux et persuadé d'être trahi, il condamne souvent sans raison. Stratège redoutable, il redistribue à son peuple les richesses de ses conquêtes.",
  Childéric: "Le fils de l'orage.\nPassif : pendant l'Obscurité, le tonnerre soigne ses armées au lieu de les blesser.\nActif : Orage.", // (étape 474 ; étape 476)
  Akhenor: "Le roi de l'ombre.\nPassif : insensible aux dégâts de l'Obscurité ; ses unités vont plus vite pendant cette phase.\nActif : Invisibilité.", // (étape 480)
  Kleomène: "L'Ardente.\nPassif : ses unités mettent le feu aux ennemis qu'elles frappent.\nActif : Déflagration.", // (étape 489)
  Néoptis: "L'Œil du néant.\nPassif : pendant l'Obscurité, ses armées et ses bâtiments sont à l'abri ; les ennemis sont ralentis dans sa zone.\nActif : Œil de la nuit.", // (étape 496)
  Atlasien: "Le prospère.\nPassif : pendant l'Abondance et le Crépuscule, ses unités se produisent 1,25 fois plus vite.\nActif : Tourelle ancienne.", // (étape 462)
  Séléna: "La reine serpent. Intelligente et perfide, veuve de trois Dieu-rois morts empoisonnés. Ses espions, « les Murmures », sont dans toutes les cours ; elle noie son peuple dans les plaisirs pour mieux le tenir.",
};

/**
 * Étape 459 : dans le salon, pendant la sélection des joueurs — le SURNOM et une courte présentation (capacités comprises) de
 * chaque Dieu-roi, donnés un par un. Sans entrée ici, le salon garde l'ancienne présentation (DIEU_ROIS_LORE).
 */
export const DIEU_ROIS_PITCH = {
  Valérion: {
    surname: '« Le protecteur »',
    text: "Gardien du royaume d'Abondance, Valérion défend ses terres derrière un énorme bouclier et un grand marteau. Passif : pendant toute l'Abondance, tous ses bâtiments se régénèrent d'eux-mêmes. Actif : il dresse un bouclier protecteur autour d'un bâtiment ou d'une unité ; une fois détruit, le bouclier peut être relancé.",
  },
  Akhenor: { // (étape 480)
    surname: "« Roi de l'ombre »",
    text: "Akhenor règne sur la nuit : quand l'Obscurité tombe, les orages et les météorites ne peuvent rien contre lui. Passif : il est insensible aux dégâts de l'Obscurité, et toutes ses unités se déplacent plus vite pendant cette phase. Actif : il rend invisible l'unité de son choix, qui disparaît aux yeux de l'ennemi pendant l'Obscurité.",
  },
  Childéric: { // (étape 474)
    surname: "« Le fils de l'orage »",
    text: "Childéric est l'enfant de la tempête : pendant l'Obscurité, l'orage ne le blesse pas, il le nourrit. Passif : la foudre qui tombe sur ses armées les soigne au lieu de les blesser, et charge son énergie. Actif : une fois l'Abondance revenue, il dépense cette énergie pour déchaîner un éclair dévastateur sur les unités ennemies.",
  },
  Néoptis: { // (étape 496)
    surname: "« L'Œil du néant »",
    text: "Néoptis règne sur l'Obscurité. Passif : pendant cette phase, ses armées et ses bâtiments sont à l'abri de ses dangers, et les unités ennemies qui entrent dans sa zone d'influence sont ralenties. Actif : Œil de la nuit. Pendant un court moment, il révèle toute la carte, ennemis compris.",
  },
  Kleomène: { // (étape 489)
    surname: "« L'Ardente »",
    text: "Kleomène enflamme tout ce qu'elle touche. Passif : ses unités mettent le feu à l'ennemi qu'elles frappent, qui brûle et perd des points de vie pendant un long moment. Actif : Déflagration. Elle choisit une zone visible de la carte et la transforme en brasier : bâtiments et unités y brûlent ensemble.",
  },
  Atlasien: { // (étape 462)
    surname: '« Le prospère »',
    text: "Dieu de la prospérité, Atlasien est aussi bon producteur que créateur de grandes machines de combat. Passif : pendant l'Abondance et le Crépuscule, ses unités se produisent plus vite que celles des autres. Actif : la Tourelle ancienne, une terrible machine mécanique qui a jadis fait sa réputation et défend aujourd'hui son territoire ; elle est invoquée depuis son centre de commandement, une seule fois par période d'Abondance.",
  },
};

/**
 * Étape 194 : la fiche complète de chaque Dieu-roi (tirée de la Bible de Geecher), affichée dans le salon, panneau « Toi » :
 * surnom, accroche, quelques traits (étiquette, valeur), puis des paragraphes (titre, texte).
 */
export const DIEU_ROIS_LORE = {
  Valérion: {
    epithet: 'Le Protecteur', // (étape 449)
    lead: "Dieu-roi juste et impitoyable, digne descendant de Xarcès, dieu de la justice : il rend justice à tous les citoyens, sans aucune clémence pour la trahison.",
    facts: [['Lignée', 'Descendant de Xarcès'], ['Couleur', 'Bleu, la justice'], ['Peuple', 'Respecté et craint']],
    sections: [
      ['Gouvernement', "Une loi égale pour tous, appliquée sans exception. Les peines sont lourdes pour quiconque trouble l'ordre établi. Fidèle à l'esprit des rois justes, il ne réserve pas la longue vie à sa cour : ses sujets honnêtes peuvent vivre aussi longtemps que les nobles."],
      ['Caractère', "Calme et froid, il parle peu, écoute longtemps avant de juger et ne revient jamais sur une sentence. Il tient toujours parole et l'exige des autres : un serment rompu est pour lui la pire des fautes."],
      ['La cicatrice', "Sous son œil droit, à demi fermé, une cicatrice pâle : le souvenir d'une trahison ancienne, source de son intransigeance. Un regard qui semble toujours juger."],
    ],
  },
  Thibalde: {
    epithet: 'Le conquérant soupçonneux',
    lead: "Dieu-roi juste au sens noble, mais à la main lourde : persuadé d'être trahi par son entourage, il condamne souvent sans raison, tout en conquérant sans relâche.",
    facts: [['Force', 'Conquête militaire'], ['Couleur', 'Pourpre, la conquête'], ['Peuple', 'Craint, peu aimé']],
    sections: [
      ['Gouvernement', "Il veut appliquer la justice comme il le faudrait, mais la répression lui semble normale et ses soupçons font tomber des innocents. En même temps, il distribue à son peuple les richesses de ses conquêtes : on le craint, on profite de ses victoires, on l'aime peu."],
      ['Caractère', "Hypervigilant, il regarde toujours qui se tient derrière lui, change souvent ses gardes et fait goûter ses plats. Sur le champ de bataille, son anxiété devient une force : il anticipe tout et ne laisse rien au hasard."],
      ['La dague', "Sa dague mécanique, lame dentelée mue par engrenages et ressorts, symbolise sa défense et sa folie sanguinaire. À ses doigts, les bagues des rois vaincus."],
    ],
  },
  Childéric: {
    epithet: "Le fils de l'orage",
    lead: "Noble parvenu qui cache ses origines paysannes : il se prétend descendant des dieux anciens et prouve sa valeur au corps à corps, au point que certains le croient héritier de Guerrion.",
    facts: [['Arme', 'La masse électrique'], ['Couleur', "Jaune d'orage"], ['Force', 'Corps à corps']],
    sections: [
      ['Histoire', "Sur plusieurs générations, sa famille est passée d'ouvriers à marchands, puis à négociants puissants, à la noblesse, et enfin aux cercles du pouvoir. Descendre de péons est très mal vu : quelques oligarques savent, mais se taisent. Il est impitoyable envers quiconque pourrait parler."],
      ['La légende', "On raconte que lorsqu'il frappe le sol de sa masse sur le champ de bataille, une tempête se lève et les éclairs jaillissent."],
      ['Caractère', "Orgueilleux et susceptible, toujours en première ligne, toujours le plus fort, toujours le plus riche. Il fonce et laisse la stratégie à ses généraux ; au fond, un sentiment d'imposture qu'il ne s'avoue jamais."],
    ],
  },
  Akhenor: {
    epithet: 'Le roi noir',
    lead: "Le seul Dieu-roi à user sans limite de la sorcellerie noire, pourtant interdite par un traité des anciens Dieu-rois : il en corrompt son peuple, qui le vénère en extase.",
    facts: [['Pouvoir', 'Sorcellerie noire'], ['Couleur', 'Noir'], ['Peuple', 'Le vénère']],
    sections: [
      ['Le roi noir', "Couronne d'épines de fer, yeux entièrement noirs, longue cape au col haut, ornements funéraires : son allure ne laisse personne indifférent. Une fumée sombre s'enroule autour de ses mains."],
      ['Les autres rois', "Détesté de tous, il n'est attaqué par personne : chacun craint d'être corrompu à son tour. Il méprise le traité et ceux qui l'ont signé, qu'il juge faibles."],
      ['Caractère', "Calme absolu, voix basse : il n'élève jamais le ton, il n'en a pas besoin. Patient et calculateur, il laisse la peur des autres travailler pour lui, et aime son peuple comme on aime ce qu'on possède."],
    ],
  },
  Kleomène: {
    epithet: 'La déesse des flammes',
    lead: "Dieu-reine des flammes, jeune et belle, déployant dans son dos deux grandes ailes de feu. Adorée de son peuple, elle ne défend pourtant que ses propres intérêts, et aime la destruction et la guerre pour le prestige qu'elles lui apportent.",
    facts: [['Force', 'Stratégie, politique'], ['Couleur', 'Orange cuivré, le soleil'], ['Peuple', 'Adulée']],
    sections: [
      ['Pourquoi on la respecte', "Pour sa beauté et son amour des arts. Elle connaît par cœur les dynasties de tous les dieux, et même les légendes de l'Autre Monde, l'au-delà d'Abondance."],
      ['Les soleils', "Sur ses deux joues, un symbole de soleil semble incrusté dans la peau, luisant d'un or pâle comme gravé de lumière."],
      ['Caractère', "Charmeuse et distante, elle parle des dieux avec passion et de son peuple avec indifférence. Moins guerrière que tacticienne, elle maîtrise les codes de la guerre et collectionne œuvres d'art et trophées de victoire."],
    ],
  },
  Néoptis: {
    epithet: "Le roi de l'ombre",
    lead: "Dieu-roi de l'ombre : nul n'a jamais vu son visage, caché sous une grande capuche noire d'où ne percent que deux yeux rouges. Calme et réfléchi, as de la stratégie, il gouverne avec brio au profit de l'oligarchie, et réprime son peuple sans pitié pour se faire respecter.",
    facts: [['Symbole', 'Les chaînes d\'or'], ['Couleur', 'Rouge rubis'], ['Force', 'Stratégie, tactique']],
    sections: [
      ['Gouvernement', "Il connaît tous les ressorts d'une bonne politique et voit les choses de façon très rationnelle : son royaume est bien dirigé, mais pour quelques-uns. Chez lui, la répression est un calcul, pas une colère."],
      ['Le bras', "Son bras gauche est mécanique, d'or et d'acier bruni, gravé de motifs égyptiens et terminé par une pince articulée : un roi qui préfère la précision à la chair. Sur sa couronne brille un diamant rouge."],
      ['Caractère', "Il ne montre jamais d'émotion, joue toujours plusieurs coups d'avance et ne fait confiance qu'à l'oligarchie, qui lui doit tout. Un chat noir aux yeux d'or ne le quitte jamais."],
    ],
  },
  Atlasien: {
    epithet: 'Le Porteur',
    lead: "Le plus vieux des Dieu-rois, maintenu debout par une armure-machine à charbon : il porte littéralement un royaume que ses propres héritiers déchirent en guerre civile.",
    facts: [['Règne', 'Près de deux siècles'], ['Couleur', 'Ivoire et argent'], ['Peuple', "L'aime et le plaint"]],
    sections: [
      ['Histoire', "Blessé au dos lors d'une ancienne bataille, il a fait construire par ses ingénieurs une armure qui le tient droit et brûle du charbon jour et nuit. Ses deux héritiers n'attendent pas sa mort : chacun tient une moitié du royaume et ils s'affrontent, tandis que le vieux roi tente encore de les réconcilier."],
      ['Gouvernement', "Bienveillant, il veut que son peuple vive aussi longtemps que les nobles, mais n'a plus la force d'imposer sa volonté."],
      ['Caractère', "Sage, lent, profondément bon ; indécis par peur de faire couler le sang de sa propre famille. Las, mais il refuse d'abdiquer tant que la paix n'est pas revenue."],
    ],
  },
  Séléna: {
    epithet: 'La reine serpent',
    lead: "Dieu-reine de la manipulation, sombre et mystérieuse : ses yeux brillent d'un vert de poison et des serpents démoniaques lui tiennent lieu de chevelure. Intelligente, perfide et patiente, elle a bâti son royaume en épousant, puis en empoisonnant, les rois qui la convoitaient.",
    facts: [['Symbole', 'Le serpent'], ['Couleur', 'Vert, le poison'], ['Force', 'Espionnage, poisons']],
    sections: [
      ['Histoire', "Mariée trois fois, chaque fois à un Dieu-roi plus puissant ; aucun n'a survécu plus de quelques années, et rien n'a jamais été prouvé. Son royaume est fait de leurs terres réunies."],
      ['Les Murmures', "Son réseau d'espions est présent dans toutes les cours d'Abondance. Ses laboratoires, nés de la révolution industrielle, distillent des poisons inédits."],
      ['Gouvernement', "Elle noie son peuple dans le confort et les plaisirs (fêtes, jeux, vices) : il vit bien et ne voit pas qu'il est surveillé et tenu."],
    ],
  },
};
