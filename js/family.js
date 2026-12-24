// The family as an indexed snapshot, Vietnamese relationship names, generation numbers and
// the tree layout (FamilyData.kt, Relations.kt, Generations.kt, TreeLayout.kt).
//
// A member is {id, uid, fullName, otherName, gender: "MALE" | "FEMALE", generation,
// birthOrder, birth, isDeceased, death, fatherId, motherId, birthPlace, address,
// burialPlace, occupation, phone, notes, createdAt, updatedAt}; a marriage is
// {id, uid, partner1Id, partner2Id, updatedAt}.

import { lifeYears, lifeStatus } from "./dates.js";

const BIG = Number.MAX_SAFE_INTEGER;

function orBig(n) {
  return n != null ? n : BIG;
}

export function siblingOrder(a, b) {
  return (orBig(a.birthOrder) - orBig(b.birthOrder)) ||
    (orBig(a.birth && a.birth.year) - orBig(b.birth && b.birth.year)) ||
    (a.id - b.id);
}

function rootOrder(a, b) {
  return (orBig(a.generation) - orBig(b.generation)) ||
    ((a.gender === "FEMALE" ? 1 : 0) - (b.gender === "FEMALE" ? 1 : 0)) ||
    (orBig(a.birth && a.birth.year) - orBig(b.birth && b.birth.year)) ||
    (a.id - b.id);
}

/**
 * Immutable, indexed snapshot of the whole family. Every screen reads one of these, so
 * relationships are worked out once per change. All walks guard against cycles, so a damaged
 * backup cannot hang the app.
 */
export class FamilyData {
  constructor(members, marriages) {
    this.members = members;
    this.marriages = marriages;
    this.byId = new Map();
    for (const m of members) this.byId.set(m.id, m);

    const children = new Map();
    for (const m of members) {
      const father = m.fatherId != null && this.byId.has(m.fatherId) && m.fatherId !== m.id ? m.fatherId : null;
      const mother = m.motherId != null && this.byId.has(m.motherId) && m.motherId !== m.id && m.motherId !== father
        ? m.motherId : null;
      if (father != null) add(children, father, m);
      if (mother != null) add(children, mother, m);
    }
    children.forEach(function (list) { list.sort(siblingOrder); });
    this.childrenIndex = children;

    const spouses = new Map();
    const sorted = marriages.slice().sort(function (x, y) { return x.id - y.id; });
    for (const marriage of sorted) {
      const a = marriage.partner1Id;
      const b = marriage.partner2Id;
      if (a === b || !this.byId.has(a) || !this.byId.has(b)) continue;
      const ofA = spouses.get(a) || [];
      if (ofA.indexOf(b) < 0) ofA.push(b);
      spouses.set(a, ofA);
      const ofB = spouses.get(b) || [];
      if (ofB.indexOf(a) < 0) ofB.push(a);
      spouses.set(b, ofB);
    }
    this.spouseIndex = spouses;
    /** Position of each member in "book order": parents before children, siblings by rank. */
    this.order = this.computeOrder();
  }

  get isEmpty() {
    return this.members.length === 0;
  }

  get size() {
    return this.members.length;
  }

  get(id) {
    return id == null ? null : this.byId.get(id) || null;
  }

  father(m) {
    const f = this.get(m.fatherId);
    return f && f.id !== m.id ? f : null;
  }

  mother(m) {
    const f = this.get(m.motherId);
    return f && f.id !== m.id ? f : null;
  }

  hasParents(m) {
    return this.father(m) != null || this.mother(m) != null;
  }

  /** Children of `id`, eldest first. */
  children(id) {
    return this.childrenIndex.get(id) || [];
  }

  /** Spouses of `id`, in the order the marriages were recorded. */
  spouses(id) {
    const ids = this.spouseIndex.get(id) || [];
    const out = [];
    for (const s of ids) {
      const m = this.byId.get(s);
      if (m) out.push(m);
    }
    return out;
  }

  /** Brothers and sisters, including half-siblings, eldest first. */
  siblings(m) {
    const result = new Map();
    const f = this.father(m);
    if (f) for (const c of this.children(f.id)) result.set(c.id, c);
    const mo = this.mother(m);
    if (mo) for (const c of this.children(mo.id)) result.set(c.id, c);
    result.delete(m.id);
    return Array.from(result.values()).sort(siblingOrder);
  }

  /** Ids of all children, grandchildren, ... of `id`. */
  descendants(id) {
    const out = new Set();
    const stack = [id];
    while (stack.length) {
      const current = stack.pop();
      for (const child of this.children(current)) {
        if (!out.has(child.id)) {
          out.add(child.id);
          stack.push(child.id);
        }
      }
    }
    out.delete(id);
    return out;
  }

  /** Ids of all parents, grandparents, ... of `id`. */
  ancestors(id) {
    const out = new Set();
    const stack = [id];
    while (stack.length) {
      const member = this.get(stack.pop());
      if (!member) continue;
      const parents = [this.father(member), this.mother(member)];
      for (const p of parents) {
        if (p && !out.has(p.id)) {
          out.add(p.id);
          stack.push(p.id);
        }
      }
    }
    out.delete(id);
    return out;
  }

  /**
   * Where the tree starts when the user has not picked anyone: the person without recorded
   * parents who heads the largest branch (normally the thủy tổ).
   */
  defaultRootId() {
    const self = this;
    const roots = this.members.filter(function (m) { return !self.hasParents(m); }).sort(rootOrder);
    let best = null;
    let bestSize = -1;
    for (const r of roots) {
      const size = this.descendants(r.id).size;
      if (size > bestSize) {
        best = r;
        bestSize = size;
      }
    }
    return best ? best.id : null;
  }

  stats() {
    let male = 0;
    let living = 0;
    let min = null;
    let max = null;
    for (const m of this.members) {
      if (m.gender !== "FEMALE") male++;
      if (!m.isDeceased) living++;
      if (m.generation != null) {
        if (min == null || m.generation < min) min = m.generation;
        if (max == null || m.generation > max) max = m.generation;
      }
    }
    const total = this.members.length;
    return {
      total: total,
      male: male,
      female: total - male,
      living: living,
      deceased: total - living,
      minGeneration: min,
      maxGeneration: max,
      generationCount: min == null || max == null ? 0 : max - min + 1,
    };
  }

  /**
   * Pre-order walk from the founders: a person, then the spouses who married into the family,
   * then each child's branch in birth order. This is the order of a printed gia phả.
   */
  computeOrder() {
    const result = new Map();
    let next = 0;
    const self = this;

    function walkFrom(start) {
      const stack = [start];
      while (stack.length) {
        const m = stack.pop();
        if (result.has(m.id)) continue;
        result.set(m.id, next++);
        for (const spouse of self.spouses(m.id)) {
          if (!result.has(spouse.id) && !self.hasParents(spouse)) result.set(spouse.id, next++);
        }
        // Pushed youngest first so that the eldest is walked first.
        const kids = self.children(m.id);
        for (let i = kids.length - 1; i >= 0; i--) {
          if (!result.has(kids[i].id)) stack.push(kids[i]);
        }
      }
    }

    const roots = this.members.filter(function (m) { return !self.hasParents(m); }).sort(rootOrder);
    for (const r of roots) if (!result.has(r.id)) walkFrom(r);
    // Only reachable when the data contains a cycle.
    const all = this.members.slice().sort(rootOrder);
    for (const m of all) if (!result.has(m.id)) walkFrom(m);
    return result;
  }

  /** Sort key for lists: by generation, then book order. */
  listOrder() {
    const order = this.order;
    return function (a, b) {
      return (orBig(a.generation) - orBig(b.generation)) || (orBig(order.get(a.id)) - orBig(order.get(b.id)));
    };
  }
}

function add(map, key, value) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

// ------------------------------------------------------------------------------------------
// Vietnamese names for relationships
// ------------------------------------------------------------------------------------------

export const Relations = {
  spouseWord: function (spouse) {
    return spouse.gender === "FEMALE" ? "Vợ" : "Chồng";
  },

  /** "Vợ", or "Vợ 1", "Vợ 2"... when there are several, in the order they were recorded. */
  spouseLabel: function (spouse, index, count) {
    return count > 1 ? Relations.spouseWord(spouse) + " " + (index + 1) : Relations.spouseWord(spouse);
  },

  childLabel: function (child) {
    const base = child.gender === "FEMALE" ? "Con gái" : "Con trai";
    const rank = child.birthOrder;
    if (rank == null) return base;
    if (rank === 1) return base + " · con trưởng";
    return base + " · con thứ " + rank;
  },

  /** "Anh trai", "Em gái (khác mẹ)"... seen from `me`. */
  siblingLabel: function (me, sibling) {
    const female = sibling.gender === "FEMALE";
    const older = isOlder(sibling, me);
    let base;
    if (older === true) base = female ? "Chị gái" : "Anh trai";
    else if (older === false) base = female ? "Em gái" : "Em trai";
    else base = female ? "Chị/em gái" : "Anh/em trai";
    let half = "";
    if (me.fatherId != null && me.fatherId === sibling.fatherId &&
      me.motherId != null && sibling.motherId != null && me.motherId !== sibling.motherId) {
      half = " (khác mẹ)";
    } else if (me.motherId != null && me.motherId === sibling.motherId &&
      me.fatherId != null && sibling.fatherId != null && me.fatherId !== sibling.fatherId) {
      half = " (khác cha)";
    }
    return base + half;
  },

  /** Who this person is in the family, for list rows: "Con trai của ...", "Vợ của ...". */
  context: function (m, data) {
    const parent = data.father(m) || data.mother(m);
    if (parent) return (m.gender === "FEMALE" ? "Con gái" : "Con trai") + " của " + parent.fullName;
    const spouse = data.spouses(m.id)[0];
    if (spouse) return (m.gender === "FEMALE" ? "Vợ" : "Chồng") + " của " + spouse.fullName;
    return "";
  },
};

function isOlder(a, b) {
  const ra = a.birthOrder;
  const rb = b.birthOrder;
  if (ra != null && rb != null && ra !== rb) return ra < rb;
  const ya = a.birth ? a.birth.year : null;
  const yb = b.birth ? b.birth.year : null;
  if (ya != null && yb != null && ya !== yb) return ya < yb;
  return null;
}

// ------------------------------------------------------------------------------------------
// Generation numbers ("đời")
// ------------------------------------------------------------------------------------------

export const Generations = {
  /**
   * Who moves with `memberId` when its generation goes from `oldGeneration` to
   * `newGeneration`, and the number each of them gets (a Map id -> generation): the children
   * counted from this person, husbands or wives who married into the family beside the one
   * the line runs through, and the same again down the generations. Only people whose number
   * fitted the old one move.
   */
  followers: function (data, memberId, oldGeneration, newGeneration) {
    const delta = newGeneration - oldGeneration;
    const start = data.get(memberId);
    const moved = new Map();
    if (delta === 0 || !start) return moved;

    const seen = new Set([memberId]);
    const queue = [[start, oldGeneration]];

    function follow(m, expected) {
      const g = m.generation;
      if (g == null) {
        // Number not filled in: it stays empty, but the people below may still fit.
        seen.add(m.id);
        queue.push([m, expected]);
      } else if (g === expected) {
        seen.add(m.id);
        moved.set(m.id, Math.max(1, g + delta));
        queue.push([m, g]);
      }
    }

    while (queue.length) {
      const item = queue.shift();
      const person = item[0];
      const before = item[1];
      for (const child of data.children(person.id)) {
        if (!seen.has(child.id) && countedFrom(data, child) === person.id) follow(child, before + 1);
      }
      if (leadsCouple(data, person)) {
        for (const spouse of data.spouses(person.id)) {
          if (!seen.has(spouse.id) && !data.hasParents(spouse)) follow(spouse, before);
        }
      }
    }
    return moved;
  },
};

/** The parent a child's generation is counted from. */
function countedFrom(data, child) {
  const father = data.father(child);
  const mother = data.mother(child);
  if (!father) return mother ? mother.id : null;
  if (!mother) return father.id;
  if (data.hasParents(mother) && !data.hasParents(father)) return mother.id;
  return father.id;
}

/**
 * Whether a husband or wife without recorded parents takes their generation from `person`:
 * true when `person` belongs to the family line, or is the husband of the founding couple.
 */
function leadsCouple(data, person) {
  return data.hasParents(person) || person.gender === "MALE";
}

// ------------------------------------------------------------------------------------------
// Tree layout
// ------------------------------------------------------------------------------------------

/** How much of the daughters' lines the tree draws: the "Ẩn con gái" and "Ẩn cháu ngoại" ticks. */
export const TreeFilter = Object.freeze({
  EVERYONE: "everyone",
  /** Daughters are drawn, their children (cháu ngoại) and those below are not. */
  NO_DAUGHTERS_CHILDREN: "noDaughtersChildren",
  /** Sons only: neither the daughters nor their children. */
  SONS_ONLY: "sonsOnly",
});

/** The filter the two ticks ask for: hiding the daughters hides their children too. */
export function treeFilterOf(hideDaughters, hideDaughtersChildren) {
  if (hideDaughters) return TreeFilter.SONS_ONLY;
  return hideDaughtersChildren ? TreeFilter.NO_DAUGHTERS_CHILDREN : TreeFilter.EVERYONE;
}

/**
 * Children drawn under `id` with `filter`: all of them, only the sons, or none for a daughter
 * whose children are hidden. The root of the tree (`isRoot`) always has her children drawn:
 * they are her own, not anyone's cháu ngoại in this tree.
 */
export function shownChildren(data, id, filter, isRoot) {
  const kids = data.children(id);
  if (filter === TreeFilter.SONS_ONLY) return kids.filter(function (c) { return c.gender !== "FEMALE"; });
  if (filter === TreeFilter.NO_DAUGHTERS_CHILDREN && !isRoot) {
    const m = data.get(id);
    if (m && m.gender === "FEMALE") return [];
  }
  return kids;
}

/** Number of people drawn below `id` at any depth in a tree rooted at `id`, with `filter`. */
export function countBelow(data, id, filter) {
  const seen = new Set();
  const stack = [id];
  while (stack.length) {
    const at = stack.pop();
    for (const child of shownChildren(data, at, filter, at === id)) {
      if (child.id !== id && !seen.has(child.id)) {
        seen.add(child.id);
        stack.push(child.id);
      }
    }
  }
  return seen.size;
}

/**
 * The lines under the name in a box of the tree, for `m` married to `spouses`:
 * {info: "Đời 3 · 1920 – 1990", status: "Đã mất · hưởng thọ 71", spouse: "Vợ: Lê Thị Hoa (đã mất)"}.
 * `info` and `spouse` may be "".
 */
export function treeNodeText(m, spouses, currentYear) {
  const info = [m.generation != null ? "Đời " + m.generation : "", lifeYears(m)]
    .filter(function (s) { return s; }).join(" · ");
  const spouse = spouses.length === 0 ? ""
    : (m.gender === "FEMALE" ? "Chồng: " : "Vợ: ") +
      spouses.map(function (s) { return s.isDeceased ? s.fullName + " (đã mất)" : s.fullName; }).join(", ");
  return { info: info, status: lifeStatus(m, currentYear), spouse: spouse };
}

/**
 * Positions of the descendant tree of one person: leaves take consecutive columns and every
 * parent sits centred over its first and last child, so branches never overlap. `filter`
 * (TreeFilter) leaves out the daughters' lines, or only their children. Returns null when the
 * root is unknown. metrics = {nodeWidth, nodeHeight, horizontalGap, verticalGap}.
 */
export function buildTree(data, rootId, collapsed, metrics, filter) {
  const rootMember = data.get(rootId);
  if (!rootMember) return null;
  const visited = new Set();
  const nodes = [];

  function grow(member, depth) {
    visited.add(member.id);
    const node = {
      member: member,
      spouses: data.spouses(member.id),
      depth: depth,
      children: [],
      x: 0,
      y: 0,
      childCount: 0,
      hiddenCount: 0,
    };
    nodes.push(node);
    const own = shownChildren(data, member.id, filter, depth === 0);
    const kids = own.filter(function (k) { return !visited.has(k.id); });
    node.childCount = kids.length;
    if (collapsed.has(member.id)) {
      // A daughter whose children the filter leaves out has nothing folded away.
      node.hiddenCount = own.length > 0 ? countBelow(data, member.id, filter) : 0;
    } else {
      // A person reachable twice (cousins who married) is drawn only once.
      for (const kid of kids) if (!visited.has(kid.id)) node.children.push(grow(kid, depth + 1));
    }
    return node;
  }

  const root = grow(rootMember, 0);
  const level = metrics.nodeHeight + metrics.verticalGap;
  let nextX = 0;

  function place(node) {
    node.y = node.depth * level;
    if (node.children.length === 0) {
      node.x = nextX;
      nextX += metrics.nodeWidth + metrics.horizontalGap;
    } else {
      for (const c of node.children) place(c);
      node.x = (node.children[0].x + node.children[node.children.length - 1].x) / 2;
    }
  }
  place(root);

  // Elbow connectors: down from the parent, across, and down to each child.
  const connectors = [];
  const half = metrics.nodeWidth / 2;
  for (const node of nodes) {
    if (node.children.length === 0) continue;
    const px = node.x + half;
    const bottom = node.y + metrics.nodeHeight;
    const midY = bottom + metrics.verticalGap / 2;
    connectors.push([px, bottom, px, midY]);
    const firstX = node.children[0].x + half;
    const lastX = node.children[node.children.length - 1].x + half;
    connectors.push([Math.min(firstX, px), midY, Math.max(lastX, px), midY]);
    for (const child of node.children) connectors.push([child.x + half, midY, child.x + half, child.y]);
  }

  let maxDepth = 0;
  for (const n of nodes) if (n.depth > maxDepth) maxDepth = n.depth;
  return {
    root: root,
    nodes: nodes,
    connectors: connectors,
    width: nextX - metrics.horizontalGap,
    height: (maxDepth + 1) * level - metrics.verticalGap,
    metrics: metrics,
    nodeAt: function (x, y) {
      for (const n of nodes) {
        if (x >= n.x && x <= n.x + metrics.nodeWidth && y >= n.y && y <= n.y + metrics.nodeHeight) return n;
      }
      return null;
    },
    find: function (memberId) {
      for (const n of nodes) if (n.member.id === memberId) return n;
      return null;
    },
  };
}
