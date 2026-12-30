export type TournamentFormat =
  | 'single_elimination'
  | 'double_elimination'
  | 'round_robin'
  | 'group_stage'
  | 'group_knockout'
  | 'custom';

export interface BracketSeed {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface GeneratedMatch {
  matchKey: string;
  stage: 'winners' | 'losers' | 'grand_final' | 'group' | 'knockout' | 'custom';
  groupName?: string;
  round: number;
  position: number;
  participantAId?: string;
  participantAName: string;
  participantBId?: string;
  participantBName: string;
  scoreA: number | null;
  scoreB: number | null;
  winnerId?: string;
  winnerName?: string;
  nextMatchKey?: string;
  nextSlot?: 'A' | 'B';
  loserNextMatchKey?: string;
  loserNextSlot?: 'A' | 'B';
  status: 'scheduled' | 'completed' | 'bye';
  scheduledAt?: string;
  notes?: string;
}

export const TOURNAMENT_FORMAT_LABELS: Record<TournamentFormat, string> = {
  single_elimination: 'Single Elimination',
  double_elimination: 'Double Elimination',
  round_robin: 'Round Robin',
  group_stage: 'Group Stage',
  group_knockout: 'Group Stage + Knockout',
  custom: 'Custom Bracket',
};

function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export function generateSingleElimination(seeds: BracketSeed[], prefix = 'W'): GeneratedMatch[] {
  if (seeds.length < 2) return [];
  const size = nextPowerOfTwo(seeds.length);
  const totalRounds = Math.log2(size);
  const matches: GeneratedMatch[] = [];
  const padded: Array<BracketSeed | null> = [...seeds];
  while (padded.length < size) padded.push(null);

  for (let r = 1; r <= totalRounds; r++) {
    const matchCount = size / Math.pow(2, r);
    for (let pos = 0; pos < matchCount; pos++) {
      const matchKey = `${prefix}-R${r}-M${pos + 1}`;
      const nextMatchKey = r < totalRounds ? `${prefix}-R${r + 1}-M${Math.floor(pos / 2) + 1}` : undefined;
      const nextSlot: 'A' | 'B' | undefined = r < totalRounds ? (pos % 2 === 0 ? 'A' : 'B') : undefined;

      if (r === 1) {
        const a = padded[pos * 2];
        const b = padded[pos * 2 + 1];
        const isBye = (a && !b) || (!a && b);
        const autoWinner = a && !b ? a : !a && b ? b : null;
        matches.push({
          matchKey,
          stage: prefix === 'KO' ? 'knockout' : 'winners',
          round: r,
          position: pos,
          participantAId: a?.id,
          participantAName: a?.name || 'BYE',
          participantBId: b?.id,
          participantBName: b?.name || 'BYE',
          scoreA: null,
          scoreB: null,
          winnerId: autoWinner?.id,
          winnerName: autoWinner?.name,
          nextMatchKey,
          nextSlot,
          status: isBye ? 'bye' : 'scheduled',
        });
      } else {
        matches.push({
          matchKey,
          stage: prefix === 'KO' ? 'knockout' : 'winners',
          round: r,
          position: pos,
          participantAName: 'TBD',
          participantBName: 'TBD',
          scoreA: null,
          scoreB: null,
          nextMatchKey,
          nextSlot,
          status: 'scheduled',
        });
      }
    }
  }

  // Auto-propagate Round 1 BYEs into Round 2
  const byKey = new Map(matches.map((m) => [m.matchKey, m]));
  for (const m of matches) {
    if (m.status === 'bye' && m.winnerId && m.nextMatchKey && m.nextSlot) {
      const target = byKey.get(m.nextMatchKey);
      if (target) {
        if (m.nextSlot === 'A') {
          target.participantAId = m.winnerId;
          target.participantAName = m.winnerName || 'TBD';
        } else {
          target.participantBId = m.winnerId;
          target.participantBName = m.winnerName || 'TBD';
        }
      }
    }
  }

  return matches;
}

export function generateDoubleElimination(seeds: BracketSeed[]): GeneratedMatch[] {
  const winners = generateSingleElimination(seeds, 'W');
  if (winners.length === 0) return [];
  const size = nextPowerOfTwo(seeds.length);
  const wRounds = Math.log2(size);
  const matches: GeneratedMatch[] = [...winners];

  // Losers bracket (simplified full elimination path matching winners rounds)
  const losers: GeneratedMatch[] = [];
  const lbMatchesCount = Math.max(1, size / 2 - 1);
  for (let i = 0; i < lbMatchesCount; i++) {
    const nextKey = i < lbMatchesCount - 1 ? `L-R${i + 2}-M1` : 'GF-1';
    losers.push({
      matchKey: `L-R${i + 1}-M1`,
      stage: 'losers',
      round: i + 1,
      position: 0,
      participantAName: 'Loser TBD',
      participantBName: 'Loser TBD',
      scoreA: null,
      scoreB: null,
      nextMatchKey: nextKey,
      nextSlot: i < lbMatchesCount - 1 ? 'A' : 'B',
      status: 'scheduled',
    });
  }

  // Link last winners final to Grand Final slot A
  const wFinal = matches.find((m) => m.matchKey === `W-R${wRounds}-M1`);
  if (wFinal) {
    wFinal.nextMatchKey = 'GF-1';
    wFinal.nextSlot = 'A';
    if (losers.length > 0) {
      wFinal.loserNextMatchKey = losers[losers.length - 1].matchKey;
      wFinal.loserNextSlot = 'B';
    }
  }

  // Link round 1 losers into first losers match slots
  const r1Winners = matches.filter((m) => m.stage === 'winners' && m.round === 1);
  r1Winners.forEach((m, idx) => {
    if (losers[0] && idx < 2) {
      m.loserNextMatchKey = losers[0].matchKey;
      m.loserNextSlot = idx % 2 === 0 ? 'A' : 'B';
    }
  });

  matches.push(...losers);
  matches.push({
    matchKey: 'GF-1',
    stage: 'grand_final',
    round: wRounds + 1,
    position: 0,
    participantAName: 'Winners Champ',
    participantBName: 'Losers Champ',
    scoreA: null,
    scoreB: null,
    status: 'scheduled',
  });

  return matches;
}

export function generateRoundRobin(seeds: BracketSeed[], groupName?: string, stage: GeneratedMatch['stage'] = 'group'): GeneratedMatch[] {
  if (seeds.length < 2) return [];
  const matches: GeneratedMatch[] = [];
  const list: Array<BracketSeed | null> = [...seeds];
  if (list.length % 2 === 1) list.push(null);

  const n = list.length;
  const rounds = n - 1;
  const half = n / 2;

  for (let r = 0; r < rounds; r++) {
    let pos = 0;
    for (let i = 0; i < half; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (!a || !b) continue;
      const keyPrefix = groupName ? `${groupName.replace(/[^a-zA-Z0-9_-]/g, '')}-` : 'RR-';
      matches.push({
        matchKey: `${keyPrefix}R${r + 1}-M${pos + 1}`,
        stage,
        groupName,
        round: r + 1,
        position: pos,
        participantAId: a.id,
        participantAName: a.name,
        participantBId: b.id,
        participantBName: b.name,
        scoreA: null,
        scoreB: null,
        status: 'scheduled',
      });
      pos++;
    }
    // Circle rotation keeping index 0 fixed
    const last = list.pop()!;
    list.splice(1, 0, last);
  }
  return matches;
}

export function generateGroupStage(seeds: BracketSeed[], withKnockout: boolean): GeneratedMatch[] {
  if (seeds.length < 2) return [];
  const groupCount = seeds.length >= 8 ? 2 : 1;
  const groups: BracketSeed[][] = Array.from({ length: groupCount }, () => []);
  seeds.forEach((s, idx) => groups[idx % groupCount].push(s));

  const matches: GeneratedMatch[] = [];
  groups.forEach((grp, idx) => {
    const label = `Group ${String.fromCharCode(65 + idx)}`;
    matches.push(...generateRoundRobin(grp, label, 'group'));
  });

  if (withKnockout) {
    const koSlots: BracketSeed[] =
      groupCount === 2
        ? [
            { id: 'tbd-a1', name: 'Group A #1' },
            { id: 'tbd-b2', name: 'Group B #2' },
            { id: 'tbd-b1', name: 'Group B #1' },
            { id: 'tbd-a2', name: 'Group A #2' },
          ]
        : [
            { id: 'tbd-a1', name: 'Group A #1' },
            { id: 'tbd-a2', name: 'Group A #2' },
          ];
    matches.push(...generateSingleElimination(koSlots, 'KO'));
  }

  return matches;
}

export function generateBracket(format: TournamentFormat, seeds: BracketSeed[]): GeneratedMatch[] {
  switch (format) {
    case 'single_elimination':
      return generateSingleElimination(seeds);
    case 'double_elimination':
      return generateDoubleElimination(seeds);
    case 'round_robin':
      return generateRoundRobin(seeds, undefined, 'group');
    case 'group_stage':
      return generateGroupStage(seeds, false);
    case 'group_knockout':
      return generateGroupStage(seeds, true);
    case 'custom':
      return seeds.length >= 2
        ? [
            {
              matchKey: 'CUSTOM-M1',
              stage: 'custom',
              round: 1,
              position: 0,
              participantAId: seeds[0].id,
              participantAName: seeds[0].name,
              participantBId: seeds[1].id,
              participantBName: seeds[1].name,
              scoreA: null,
              scoreB: null,
              status: 'scheduled',
            },
          ]
        : [];
  }
}

export interface StandingRow {
  id: string;
  name: string;
  played: number;
  wins: number;
  losses: number;
  draws: number;
  points: number;
}

export function computeStandings(matches: GeneratedMatch[]): StandingRow[] {
  const map = new Map<string, StandingRow>();
  const ensure = (id: string | undefined, name: string): StandingRow | null => {
    if (!id || name === 'BYE' || name === 'TBD' || name.startsWith('Group ')) return null;
    if (!map.has(id)) {
      map.set(id, { id, name, played: 0, wins: 0, losses: 0, draws: 0, points: 0 });
    }
    return map.get(id)!;
  };

  for (const m of matches) {
    if (m.status !== 'completed') continue;
    const a = ensure(m.participantAId, m.participantAName);
    const b = ensure(m.participantBId, m.participantBName);
    if (!a || !b) continue;
    a.played += 1;
    b.played += 1;
    if (m.winnerId === a.id) {
      a.wins += 1;
      a.points += 3;
      b.losses += 1;
    } else if (m.winnerId === b.id) {
      b.wins += 1;
      b.points += 3;
      a.losses += 1;
    } else {
      a.draws += 1;
      b.draws += 1;
      a.points += 1;
      b.points += 1;
    }
  }

  return Array.from(map.values()).sort(
    (x, y) => y.points - x.points || y.wins - x.wins || x.losses - y.losses
  );
}
