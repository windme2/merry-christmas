import type { AppState, Participant } from "./types";

export const FLIGHT_DURATION_MS = 5000;
export const DRAW_DURATION_MS = FLIGHT_DURATION_MS + 300;

export function normalizeParticipantCode(code: string) {
  return code.trim().normalize("NFKC").toLowerCase();
}

/** Each edge points from the person drawing to the owner of the gift. */
export function availableGivers(
  { participants, matches }: Pick<AppState, "participants" | "matches">,
  drawerId: string,
): Participant[] {
  const count = participants.length;
  if (count < 3 || matches.length >= count) return [];
  const ids = new Set(participants.map((p) => p.id));
  const codes = participants.map((p) => normalizeParticipantCode(p.code)).filter(Boolean);
  if (ids.size !== count || !ids.has(drawerId) || new Set(codes).size !== codes.length) return [];

  const previous = new Map<string, string>();
  const drawn = new Set<string>();
  for (const { drawerId: from, giverId: to } of matches) {
    if (!ids.has(from) || !ids.has(to) || drawn.has(from) || previous.has(to)
      || from === to || previous.get(from) === to) return [];
    previous.set(to, from);
    drawn.add(from);
  }
  if (drawn.has(drawerId)) return [];

  // Join two different open chains until the last draw closes one full ring.
  // This leaves a valid completion for every draw order, including the last two people.
  let head = drawerId;
  while (previous.has(head)) head = previous.get(head)!;
  const last = matches.length === count - 1;
  return participants.filter(({ id }) =>
    !previous.has(id) && id !== drawerId && id !== previous.get(drawerId)
    && (last ? id === head : id !== head),
  );
}
