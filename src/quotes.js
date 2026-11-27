// Citations du jour : productivité le matin, repos et ménagement le soir.
// Uniquement des auteurs du domaine public (traductions maison pour les textes anciens) et des proverbes,
// pour éviter les citations inventées ou mal attribuées. Une par jour, dans un ordre fixe.

export const MORNING_QUOTES = [
  { text: "Ce n'est pas que nous ayons peu de temps, c'est que nous en perdons beaucoup.", author: 'Sénèque', source: 'De la brièveté de la vie' },
  { text: 'Rien ne sert de courir ; il faut partir à point.', author: 'Jean de La Fontaine', source: 'Le Lièvre et la Tortue' },
  { text: "Il n'y a pas de vent favorable pour qui ne sait pas où il va.", author: 'Sénèque', source: 'Lettres à Lucilius' },
  { text: 'Hâtez-vous lentement, et sans perdre courage, vingt fois sur le métier remettez votre ouvrage.', author: 'Nicolas Boileau', source: 'L’Art poétique' },
  { text: 'Pendant qu’on la remet à plus tard, la vie passe.', author: 'Sénèque', source: 'Lettres à Lucilius' },
  { text: 'Bien faire vaut mieux que bien dire.', author: 'Benjamin Franklin', source: 'Almanach du pauvre Richard' },
  { text: 'Un voyage de mille lieues commence par un premier pas.', author: 'Lao-Tseu', source: 'Tao-tö-king' },
  { text: 'Le travail éloigne de nous trois grands maux : l’ennui, le vice et le besoin.', author: 'Voltaire', source: 'Candide' },
  { text: 'Beaucoup, mais pas beaucoup de choses.', author: 'Pline le Jeune', source: 'Lettres' },
  { text: 'Tu aimes la vie ? Alors ne gaspille pas le temps : c’est l’étoffe dont la vie est faite.', author: 'Benjamin Franklin', source: 'Almanach du pauvre Richard' },
  { text: 'La patience et la longueur de temps font plus que force ni que rage.', author: 'Jean de La Fontaine', source: 'Le Lion et le Rat' },
  { text: "Ce n'est pas parce que les choses sont difficiles que nous n'osons pas, c'est parce que nous n'osons pas qu'elles sont difficiles.", author: 'Sénèque', source: 'Lettres à Lucilius' },
  { text: 'Le matin, quand tu as du mal à te lever, dis-toi : je me lève pour faire mon œuvre.', author: 'Marc Aurèle', source: 'Pensées' },
  { text: 'Le temps est ce que nous désirons le plus, et ce que nous employons le plus mal.', author: 'William Penn', source: 'Fruits de la solitude' },
  { text: 'Petit à petit, l’oiseau fait son nid.', author: 'Proverbe' },
  { text: 'Hâte-toi lentement.', author: 'Auguste', source: 'rapporté par Suétone' },
  { text: 'Compte chaque jour comme une vie à part entière.', author: 'Sénèque', source: 'Lettres à Lucilius' },
  { text: 'Ne remets pas à demain ce que tu peux faire aujourd’hui.', author: 'Proverbe' },
  { text: "Accomplis chaque action de ta vie comme si c'était la dernière.", author: 'Marc Aurèle', source: 'Pensées' },
  { text: 'Chaque chose en son temps.', author: 'Proverbe' },
];

export const EVENING_QUOTES = [
  { text: "Il faut donner du repos à l'esprit : il se relève meilleur et plus vif après s'être reposé.", author: 'Sénèque', source: 'De la tranquillité de l’âme' },
  { text: 'Qui veut voyager loin ménage sa monture.', author: 'Jean Racine', source: 'Les Plaideurs' },
  { text: 'Quand je danse, je danse ; quand je dors, je dors.', author: 'Michel de Montaigne', source: 'Essais' },
  { text: "L'arc toujours tendu finit par se rompre.", author: 'Proverbe latin' },
  { text: 'Nulle part on ne trouve de retraite plus paisible que dans sa propre âme.', author: 'Marc Aurèle', source: 'Pensées' },
  { text: 'La nuit porte conseil.', author: 'Proverbe' },
  { text: 'Il y a ce qui dépend de nous, et ce qui ne dépend pas de nous.', author: 'Épictète', source: 'Manuel' },
  { text: 'Il faut cultiver notre jardin.', author: 'Voltaire', source: 'Candide' },
  { text: 'Tout le malheur des hommes vient de ne savoir pas demeurer en repos dans une chambre.', author: 'Blaise Pascal', source: 'Pensées' },
  { text: 'Demain est un autre jour.', author: 'Proverbe' },
  { text: "Ne demande pas que les choses arrivent comme tu le veux, mais veuille qu'elles arrivent comme elles arrivent, et ta vie sera paisible.", author: 'Épictète', source: 'Manuel' },
  { text: 'Contentement passe richesse.', author: 'Proverbe' },
  { text: 'Te ménager ce soir, c’est être efficace demain.', author: 'Conseil d’Ordo' },
  { text: 'Le repos est le meilleur ami de l’effort.', author: 'Conseil d’Ordo' },
  { text: 'Ce que tu n’as pas fini aujourd’hui t’attendra demain ; toi, tu as besoin de dormir ce soir.', author: 'Conseil d’Ordo' },
  { text: 'Une journée réussie n’est pas une journée remplie, c’est une journée où l’essentiel a avancé.', author: 'Conseil d’Ordo' },
];

function dayIndex(day) {
  const [y, m, d] = String(day).slice(0, 10).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function quoteOfDay(day, kind = 'morning') {
  const list = kind === 'evening' ? EVENING_QUOTES : MORNING_QUOTES;
  // Décalage différent matin/soir pour ne pas suivre le même rythme.
  const q = list[(dayIndex(day) + (kind === 'evening' ? 7 : 0)) % list.length];
  return { ...q, kind };
}

export function quoteMarkdown(q) {
  return `> « ${q.text.replace(/[.]$/, '')} »  \n> — ${q.author}${q.source ? `, _${q.source}_` : ''}`;
}
