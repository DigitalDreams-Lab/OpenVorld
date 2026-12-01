import { api } from '../api';
import { emit, getState, setState, toast } from '../store';
import { play } from '../audio/sfx';

/** Load the vorld again (a room made after it was loaded is not in it yet) and tell the map. */
export async function reloadVorld(wid: string) {
  const w = await api(`/vorlds/${wid}/vorld`);
  setState({ vorld: w }); emit('vorld', w);
}

/** Open the all-hands room, which a new vorld only gets the first time it is asked for: the vorld is reloaded first, so the room is there to show. */
export async function openAllHandsRoom() {
  const wid = getState().vorldId; if (!wid) return;
  play('ui.open');
  try {
    const r = await api(`/vorlds/${wid}/allhands`);
    if (!(getState().vorld.parties ?? []).some((p: any) => p.id === r.party)) await reloadVorld(wid);
    setState({ modal: null, talkingTo: null, partyEdit: null, partyId: r.party });
  } catch (e: any) { toast({ kind: 'error', title: e.message }); }
}
