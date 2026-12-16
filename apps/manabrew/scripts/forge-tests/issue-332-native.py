#!/usr/bin/env python3
"""#332: drive the real native interactive Forge worker, without a relay or user data.

Run with an existing, version-bound worker command after "--". Each case uses
synthetic decks and external seats, and requires consumed decision-journal
entries plus observed game state. No recovery files or production games.
"""
import argparse
import json
import subprocess
import tempfile
import time
import uuid

ap = argparse.ArgumentParser()
ap.add_argument("--case", choices=["saga-hit", "saga-miss", "brago-cast"], required=True)
ap.add_argument("--seed", type=int, default=424242)
ap.add_argument("worker", nargs=argparse.REMAINDER)
args = ap.parse_args()
worker = args.worker[1:] if args.worker[:1] == ["--"] else args.worker
assert worker, "supply the existing native worker command after --"
sid = "issue332-" + args.case + "-" + uuid.uuid4().hex[:8]
saga = "Urza's Saga"
target = "Sol Ring"
creature = "Thraben Inspector"

def card(name):
    return {"name": name}

def player(i):
    commander = "Brago, King Eternal" if i == 1 else "Malcolm, Keen-Eyed Navigator"
    if i == 0 and args.case.startswith("saga"):
        names = [saga] * 24 + ["Island"] * (74 if args.case == "saga-hit" else 75)
        if args.case == "saga-hit":
            names.append(target)
    elif i == 1 and args.case == "brago-cast":
        names = ["Plains"] * 60 + [creature] * 39
    else:
        names = ["Island"] * 99
    return {"name": "Fixture seat " + str(i), "ai": False, "bot": False,
            "commanderNames": [commander],
            "deck": [card(x) for x in names] + [{"name": commander, "commander": True}]}

def name(c):
    if not isinstance(c, dict):
        return ""
    return c.get("identity", {}).get("name") or c.get("name") or c.get("cardName") or ""

def decode(raw):
    return json.loads(raw) if isinstance(raw, str) and raw else raw

def emit(event, **fields):
    print(json.dumps({"event": event, **fields}, ensure_ascii=False), flush=True)

request = {"gameId": sid, "variant": "Commander", "startingLife": 40,
           "seed": args.seed, "snapshotRecording": False,
           "decisionJournal": True, "journalRewind": False,
           "decisionJournalCommitBarrier": True, "players": [player(i) for i in range(4)]}
with tempfile.TemporaryFile(mode="w+t") as errors:
    proc = subprocess.Popen(worker, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=errors, text=True, bufsize=1)
    def call(command, **extra):
        proc.stdin.write(json.dumps({"command": command, "sessionId": sid, **extra}) + "\n")
        proc.stdin.flush()
        for line in proc.stdout:
            try:
                reply = json.loads(line)
            except ValueError:
                continue
            if not isinstance(reply, dict) or not isinstance(reply.get("ok"), bool):
                continue
            if not reply["ok"]:
                raise RuntimeError(f"{command}: {reply.get('error')}")
            return reply.get("result")
        raise RuntimeError(f"worker stopped during {command}")

    def poll(command, **extra):
        end = time.monotonic() + 30
        while time.monotonic() < end:
            value = decode(call(command, **extra))
            if value:
                return value
            time.sleep(.005)
        raise TimeoutError(command)

    def next_prompt(last):
        end = time.monotonic() + 30
        while time.monotonic() < end:
            # The worker's getPrompt exposes its single global pending prompt;
            # playerIndex is not a filter. Use the actual decidingPlayerId.
            p = decode(call("getPrompt", playerIndex=0))
            if p and p["promptId"] != last:
                seat = int(p["decidingPlayerId"].removeprefix("player-"))
                assert 0 <= seat < 4
                return seat, p
            if decode(call("getGameOver")) is True:
                raise RuntimeError("game ended before witness")
            time.sleep(.005)
        raise TimeoutError("next prompt")

    def snapshot(i):
        s = decode(call("getSnapshot", viewer=i))
        return s.get("gameView", s)

    def zone(s, i, z):
        return [c for q in s.get("zones", []) if q.get("zone") == z
                and q.get("ownerId") == f"player-{i}" for c in q.get("cards", [])]

    try:
        emit("start", case=args.case, seed=args.seed, gameId=sid)
        call("startGame", payload=json.dumps(request))
        initial = poll("readDecisionJournal")
        assert initial.get("commitBarrier") and initial.get("nextSequence") == 1
        call("acknowledgeDecisionJournal", sequence="0")
        last = None
        saga_id = target_id = None
        target_seen_outside_library = False
        saga_stack = set()
        saga_counters = set()
        target_selected = False
        creature_cast = creature_paid = False
        last_payment = None
        seq = 0
        for step in range(850):
            i, p = next_prompt(last)
            last = p["promptId"]
            inp = p["input"]
            kind = inp["type"]
            s = snapshot(1 if args.case == "brago-cast" else 0)
            hand0 = zone(s, 0, "hand")
            bf0 = zone(s, 0, "battlefield")
            gy0 = zone(s, 0, "graveyard")
            if args.case.startswith("saga") and not target_selected:
                target_seen_outside_library |= any(name(c) == target for c in hand0 + bf0 + gy0)
            if saga_id:
                for c in bf0:
                    if c.get("id") == saga_id:
                        counters = json.dumps(c.get("counters", {}), sort_keys=True)
                        if counters not in saga_counters:
                            saga_counters.add(counters)
                            emit("saga_counters", sequence=seq, counters=c.get("counters"))
                for item in s.get("stack", []):
                    if name(item.get("sourceCard", {})) == saga:
                        witness = json.dumps({k:item.get(k) for k in ["description","label","text","id","abilityName","isCasting"]}, sort_keys=True)
                        if witness not in saga_stack:
                            saga_stack.add(witness)
                            emit("saga_stack", sequence=seq, stack=witness)
                if any(c.get("id") == saga_id for c in gy0):
                    if args.case == "saga-hit":
                        assert target_selected and not target_seen_outside_library, "Sol Ring not a confirmed library selection"
                        assert any(c.get("id") == target_id and name(c) == target for c in bf0), "selected Sol Ring did not enter battlefield"
                    else:
                        assert not target_selected and not any(name(c) == target for c in bf0), "unexpected artifact"
                    emit("saga_terminal", case=args.case, journalSequence=seq,
                         selected=target_selected, sagaInGraveyard=True,
                         targetOnBattlefield=any(name(c)==target for c in bf0),
                         countersObserved=len(saga_counters), stackWitnesses=len(saga_stack))
                    assert any("III" in x for x in saga_stack), "missing chapter III stack witness"
                    assert json.dumps({"Lore":3}, sort_keys=True) in saga_counters, "missing third lore counter"
                    emit("PASS", case=args.case)
                    break
            if args.case == "brago-cast" and creature_cast and any(name(c) == creature for c in zone(s, 1, "battlefield")):
                assert creature_paid, "creature entered without observed payment"
                emit("creature_terminal", journalSequence=seq, seat=1, card=creature, paid=creature_paid, battlefield=True)
                emit("PASS", case=args.case)
                break

            out = None
            if kind == "diceRolled":
                out = {"type":"diceRolledAcknowledged"}
            elif kind == "chooseStartingPlayer":
                out = {"type":"chooseStartingPlayerDecision", "playerId":p["decidingPlayerId"]}
            elif kind == "mulligan":
                out = {"type":"mulliganDecision","keep":True}
            elif kind == "mulliganPutBack":
                out = {"type":"mulliganPutBackDecision","cardIds":inp.get("handCardIds",[])[:inp.get("count",0)]}
            elif kind == "chooseAction":
                out = {"type":"pass"}
                actions = [a for a in inp.get("actions", []) if a.get("type") == "cast"]
                hand = {c.get("id"):name(c) for c in zone(s, i, "hand")}
                pick = None
                if i == 0 and args.case.startswith("saga"):
                    if saga_id is None:
                        pick = next((a for a in actions if hand.get(a.get("cardId")) == saga), None)
                        if pick:
                            saga_id = pick["cardId"]
                            emit("play_saga", sequence=seq, action=pick, hand=list(hand.values()))
                    else:
                        pick = next((a for a in actions if hand.get(a.get("cardId")) == "Island"), None)
                elif i == 1 and args.case == "brago-cast":
                    pick = next((a for a in actions if hand.get(a.get("cardId")) == "Plains"), None)
                    if pick is None and not creature_cast and any(name(c) == "Plains" for c in zone(s,1,"battlefield")):
                        pick = next((a for a in actions if hand.get(a.get("cardId")) == creature), None)
                        if pick:
                            creature_cast = True
                            emit("creature_cast_prompt", sequence=seq, seat=i, action=pick)
                if pick:
                    out = {"type":"act","actionId":pick["id"]}
                if step < 25 and i in (0,1) and actions:
                    emit("initial_actions", sequence=seq, seat=i, hand=list(hand.values()),
                         actions=[{"id":a.get("id"),"cardId":a.get("cardId"),"label":a.get("label")} for a in actions[:10]])
            elif kind == "payManaCost":
                if args.case == "brago-cast" and i == 1 and creature_cast:
                    emit("creature_payment_prompt", sequence=seq, seat=i, canConfirmFromPool=inp.get("canConfirmFromPool"), cost=inp.get("cost"))
                    creature_paid = True
                if inp.get("canConfirmFromPool"):
                    out = {"type":"pay","auto":False}
                elif last_payment == (i, inp.get("cardId")):
                    raise RuntimeError("unexpected repeated payment prompt")
                else:
                    last_payment = (i, inp.get("cardId"))
                    out = {"type":"pay","auto":True}
            elif kind == "chooseCards":
                cards = inp.get("cards", [])
                emit("choose_cards", sequence=seq, seat=i, min=inp.get("min"), max=inp.get("max"),
                     names=[name(c) for c in cards])
                wanted = [c for c in cards if name(c) == target]
                if args.case.startswith("saga") and i == 0 and saga_id and wanted:
                    assert args.case == "saga-hit"
                    assert [name(c) for c in cards] == [target], "incorrect Saga candidate list"
                    target_id = wanted[0]["id"]
                    target_selected = True
                    chosen = [target_id]
                else:
                    chosen = [c["id"] for c in cards[:inp.get("min",0)]]
                out = {"type":"chooseCardsDecision","chosenCardIds":chosen}
            elif kind == "chooseBoolean":
                out = {"type":"decision","value":True}
            elif kind == "chooseAttackers":
                out = {"type":"declareAttackers","assignments":[]}
            elif kind == "chooseBlockers":
                out = {"type":"declareBlockers","assignments":[]}
            elif kind == "revealCards":
                out = {"type":"revealCardsAcknowledged"}
            elif kind == "chooseNumber":
                out = {"type":"numberDecision","chosenNumber":inp.get("min",0)}
            elif kind == "chooseFromSelection":
                out = {"type":"selectionDecision","chosenIndices":list(range(inp.get("minTotal",0)))}
            elif kind == "chooseBoardTargets":
                out = {"type":"boardTargetsDecision","chosen":inp.get("candidates",[])[:inp.get("minTargets",1)]}
            elif kind == "reorder":
                out = {"type":"reorderDecision","orderedIds":[c["id"] for c in inp.get("items",[])]}
            elif kind == "scry":
                out = {"type":"scryDecision","zoneCardIds":[[c["id"] for c in inp.get("cards",[])] if j==0 else [] for j,_ in enumerate(inp.get("zones",[]))]}
            else:
                raise RuntimeError("unhandled prompt "+kind+": "+json.dumps(inp)[:1000])
            if kind != "payManaCost":
                last_payment = None
            action = {"type":kind,"output":out}
            call("submitAction", payload=json.dumps(action))
            batch = poll("readDecisionJournal")
            entries = batch["entries"]
            assert len(entries) == 1 and entries[0]["sequence"] == seq + 1
            assert entries[0]["prompt"] == p and entries[0]["action"] == action, "decision not actually consumed"
            seq += 1
            call("acknowledgeDecisionJournal", sequence=str(seq))
        else:
            raise RuntimeError("fixture decision limit reached without witness")
    except Exception:
        errors.seek(0)
        emit("worker_stderr", tail=errors.read()[-2000:])
        raise
    finally:
        try:
            proc.stdin.close()
            proc.wait(timeout=10)
        except (BrokenPipeError, subprocess.TimeoutExpired):
            proc.terminate()
            proc.wait(timeout=10)