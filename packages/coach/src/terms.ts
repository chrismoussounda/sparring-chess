import type { Language } from '@sparring/shared';
import type { Motif } from '@sparring/tactics';

/** Chess terms the coach should use in each language. */
const MOTIF_TERMS: Partial<Record<Motif, Record<Language, string>>> = {
  fork: { en: 'fork', fr: 'fourchette' },
  pin: { en: 'pin', fr: 'clouage' },
  skewer: { en: 'skewer', fr: 'enfilade' },
  discoveredAttack: { en: 'discovered attack', fr: 'attaque à la découverte' },
  doubleCheck: { en: 'double check', fr: 'échec double' },
  xRayAttack: { en: 'x-ray attack', fr: 'attaque en rayons X' },
  deflection: { en: 'deflection', fr: 'déviation' },
  attraction: { en: 'attraction (decoy)', fr: 'attraction' },
  interference: { en: 'interference', fr: 'interception' },
  clearance: { en: 'clearance', fr: 'dégagement' },
  intermezzo: { en: 'in-between move', fr: 'coup intermédiaire' },
  hangingPiece: { en: 'hanging piece', fr: 'pièce en prise' },
  trappedPiece: { en: 'trapped piece', fr: 'pièce piégée' },
  capturingDefender: { en: 'removing the defender', fr: 'élimination du défenseur' },
  sacrifice: { en: 'sacrifice', fr: 'sacrifice' },
  quietMove: { en: 'quiet move', fr: 'coup tranquille' },
  defensiveMove: { en: 'defensive move', fr: 'coup défensif' },
  exposedKing: { en: 'exposed king', fr: 'roi exposé' },
  attackingF2F7: { en: 'attack on f2/f7', fr: 'attaque sur f2/f7' },
  advancedPawn: { en: 'advanced pawn', fr: 'pion avancé' },
  promotion: { en: 'promotion', fr: 'promotion' },
  underPromotion: { en: 'underpromotion', fr: 'sous-promotion' },
  enPassant: { en: 'en passant', fr: 'prise en passant' },
  castling: { en: 'castling', fr: 'roque' },
  mate: { en: 'checkmate', fr: 'mat' },
  backRankMate: { en: 'back-rank mate', fr: 'mat du couloir' },
  smotheredMate: { en: 'smothered mate', fr: 'mat à l’étouffée' },
  anastasiaMate: { en: "Anastasia's mate", fr: 'mat d’Anastasia' },
  arabianMate: { en: 'Arabian mate', fr: 'mat arabe' },
  hookMate: { en: 'hook mate', fr: 'mat du crochet' },
  bodenMate: { en: "Boden's mate", fr: 'mat de Boden' },
  doubleBishopMate: { en: 'double bishop mate', fr: 'mat des deux fous' },
  dovetailMate: { en: 'dovetail mate', fr: 'mat de la queue d’aronde' },
  kingsideAttack: { en: 'kingside attack', fr: 'attaque à l’aile roi' },
  queensideAttack: { en: 'queenside attack', fr: 'attaque à l’aile dame' },
};

const LENGTH_TAGS = new Set<Motif>(['oneMove', 'short', 'long', 'veryLong']);

/** The motifs worth naming, in the player's language. */
export function motifTerms(motifs: readonly Motif[], lang: Language): string[] {
  return motifs.flatMap((motif) => {
    if (LENGTH_TAGS.has(motif) || /^mateIn\d$/.test(motif)) return [];
    const term = MOTIF_TERMS[motif];
    return term ? [term[lang]] : [];
  });
}
