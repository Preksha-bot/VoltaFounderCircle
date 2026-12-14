/**
 * The trigger words of the 26 starting topics (spec 06 D2; ASSUMPTIONS D1, C8, C9).
 *
 * Ported from the earlier prototype's `founder-os-app/server/network/topics.js`, limited to the
 * starting list ("run 2" of spec 06 E), then extended where a topic's own name or one-line
 * example uses a word the old list lacked ("security reviews" under B2B and enterprise sales,
 * "demos" under Sales process and closing, a plural such as "RFPs").
 *
 * The extensions were written with the made-up dataset in view, so the scores that
 * `tests/dataset/tidy` prints are not a measure of how these words do on text nobody has seen.
 *
 * Plain data: `word-rules.ts` is the only file that reads it. A topic added after these were
 * written has no words here and is never guessed by the rules (spec 06 D2, "limits").
 */

/** One trigger: a pattern, and what a text that matches it adds to the topic's score. */
export interface WordRule {
  readonly pattern: RegExp;
  /** 1 (a hint), 2 (a usual word for the topic), 3 or 4 (a phrase that names it). */
  readonly weight: number;
}

/** A topic's id with the triggers that point to it. */
export interface TopicWordRules {
  readonly topicId: string;
  readonly rules: readonly WordRule[];
}

/** Builds a trigger. Every pattern ignores capitals; the weight is 2 unless given. */
function rule(pattern: string, weight = 2): WordRule {
  return { pattern: new RegExp(pattern, 'i'), weight };
}

/** The triggers of each starting topic, keyed by the topic's id (`network.topics.id`). */
export const STARTING_TOPIC_WORD_RULES: readonly TopicWordRules[] = [
  {
    topicId: 'finding-interviews',
    rules: [
      rule('interviews?\\b', 3),
      rule('(find|get|reach) (people|users|customers) to talk', 3),
      rule('(need|want|trying|hoping) to (talk|speak) (to|with)', 3),
      rule('customer discovery', 3),
    ],
  },
  {
    topicId: 'ideal-customer',
    rules: [
      rule('ideal customer|\\bicp\\b|persona|target (market|customer|segment)', 3),
      rule('who (is|are) (our|my|the) customers?', 3),
      rule('who (our|my|the) (real |ideal |actual )?(customer|buyer|user)s? (is|are)', 3),
      rule('which (segment|market)', 2),
    ],
  },
  {
    topicId: 'right-problem',
    rules: [
      rule('right problem|real problem|problem[- ]solution fit|product[- ]market fit', 3),
      rule('pivot', 3),
      rule('nobody (cares|wants)', 2),
      rule('validat', 2),
    ],
  },
  {
    topicId: 'growth-experiments',
    rules: [
      rule('experiments?\\b', 3),
      rule('a/b test|test(ing)? (a |the |one )?(channel|message|hypothesis)', 3),
    ],
  },
  {
    topicId: 'first-customer',
    rules: [
      rule('first (paying )?(customers?|sales?|clients?)\\b', 3),
      rule('no (paying )?customers? yet', 3),
      rule('get(ting)? (someone|anyone) to pay', 3),
      rule('first revenue', 2),
      rule('nobody (has )?(paid|bought)', 2),
    ],
  },
  {
    topicId: 'pilot-to-paid',
    rules: [
      rule('\\bpilots?\\b', 2),
      rule('\\btrial(s|led|ling)?\\b', 2),
      rule('paid contract|agreed to pay', 2),
      rule('(turn|convert|move)\\w*.{0,40}(paid|paying)', 3),
      rule('budget to pay', 2),
    ],
  },
  {
    topicId: 'finding-customers',
    rules: [
      rule('\\bleads?\\b', 2),
      rule('find(ing)? (more |new |our )?(customers|clients|buyers)', 3),
      rule('next (ten|10|few|\\d+) customers', 3),
      rule('where .{0,40}customers? (will )?come', 3),
      rule('prospect', 2),
      rule('outreach|cold (email|call)', 2),
      rule('pipeline', 1),
    ],
  },
  {
    topicId: 'b2b-enterprise',
    rules: [
      rule('procurement', 3),
      rule('enterprise', 2),
      rule('\\bb2b\\b', 2),
      rule(
        'hospital|health authority|government|municipal|university|school board|library board',
        1,
      ),
      rule('\\brfps?\\b|tender|vendor (list|form)', 3),
      rule('security (questionnaire|review|audit)', 4),
      rule('sales cycle', 2),
      rule('go(es|ne)? (silent|quiet)|ghost', 1),
      rule("(can't|cannot|no) (get )?(a )?(reply|response|answer)", 1),
      rule('purchase order|purchasing', 2),
    ],
  },
  {
    topicId: 'sales-process',
    rules: [
      rule('clos(e|ing) (the |a |our )?(deal|sale)', 3),
      rule('stall', 2),
      rule('objection', 2),
      rule('sales (process|script|call|pitch|playbook)', 3),
      rule('playbook', 2),
      rule('\\bdemos?\\b', 2),
    ],
  },
  {
    topicId: 'retention',
    rules: [
      rule('churn', 3),
      rule('cancel', 2),
      rule('retention|renew', 3),
      rule('stop(ped)? using', 2),
    ],
  },
  {
    topicId: 'positioning',
    rules: [
      rule('position(ing)?', 3),
      rule('messag(e|ing)', 2),
      rule('one line|one sentence|tagline|elevator', 3),
      rule('(explain|describe|say) what we do', 3),
      rule("can't repeat|(don't|doesn't) (get|understand) what we do", 3),
      rule('value prop', 3),
    ],
  },
  {
    topicId: 'ads',
    rules: [
      rule('\\bads?\\b|advertis', 3),
      rule('paid (social|channel|search)|\\bppc\\b', 3),
      rule('cost per (lead|click|signup|sign-up|acquisition)', 3),
      rule('\\bcac\\b', 2),
      rule('ad spend', 2),
    ],
  },
  {
    topicId: 'content-social',
    rules: [
      rule('linkedin|instagram|tiktok|social media', 2),
      rule('\\bpost(ed|ing|s)?\\b', 2),
      rule('newsletter|blog|content', 2),
      rule('followers|audience|likes', 2),
    ],
  },
  {
    topicId: 'launch',
    rules: [
      rule('launch', 3),
      rule('press|media coverage', 2),
      rule('get(ting)? the word out|awareness|noticed', 3),
    ],
  },
  {
    topicId: 'setting-price',
    rules: [
      rule('what to charge|how much to charge', 4),
      rule('\\bpric(e|ed|ing)\\b', 2),
      rule('\\bquote', 1),
      rule('too cheap|too expensive|underpric', 3),
    ],
  },
  {
    topicId: 'plans-tiers',
    rules: [
      rule('annual|monthly', 2),
      rule('\\btiers?\\b|\\bplans?\\b', 2),
      rule('freemium|free (plan|tier|version|users?)', 3),
      rule('paid tier|subscription', 2),
    ],
  },
  {
    topicId: 'large-customer-pricing',
    rules: [
      rule('per (location|seat|user|site)', 3),
      rule('(many|multiple|several|lots of|\\d+) (locations|sites|clinics|branches|seats)', 3),
      rule('volume discount|flat fee|enterprise pricing', 3),
      rule('clinic group|multi-site', 3),
    ],
  },
  {
    topicId: 'hiring',
    rules: [
      rule('\\bhir(e|ing)\\b', 3),
      rule('recruit', 3),
      rule('sales ?(person|people|reps?)|developer|engineer|first employee', 1),
      rule('employees?\\b', 1),
      rule('employer of record', 3),
      rule('commission|salary', 2),
      rule('job posting', 2),
      rule('(willing|want|wants|agree) to join|join (a|the|our) (startup|team|company)', 3),
    ],
  },
  {
    topicId: 'cofounder',
    rules: [
      rule('co-?founder', 4),
      rule('technical (partner|lead|hire)|\\bcto\\b', 3),
      rule('equity (split|only)', 3),
    ],
  },
  {
    topicId: 'letting-go',
    rules: [
      rule('let(ting)? .{0,20}\\bgo\\b|lay ?offs?|\\bfir(e|ing)\\b|terminat', 4),
      rule('underperform', 2),
      rule('manag(e|ing) (people|the team|staff)', 2),
    ],
  },
  {
    topicId: 'remote-team',
    rules: [rule('remote|distributed|time zones?', 3)],
  },
  {
    topicId: 'grants',
    rules: [
      rule('grants?\\b', 3),
      rule('\\birap\\b|\\bacoa\\b|sr&?ed|non-dilutive|funding program', 3),
    ],
  },
  {
    topicId: 'raising',
    rules: [
      rule('rais(e|ed|ing) (a |our |money|capital|funds)', 3),
      rule('investors?', 2),
      rule('\\bseed\\b|pre-seed|\\bround\\b|angel|\\bvcs?\\b|venture', 2),
      rule('pitch deck|term sheet|valuation', 3),
    ],
  },
  {
    topicId: 'revenue-or-investment',
    rules: [
      rule('come back when you have (customers|revenue|traction)', 4),
      rule('(investment|funding|investors?) (first|before)', 3),
      rule('without revenue|pre-revenue', 3),
      rule('customers (first|before)', 2),
    ],
  },
  {
    topicId: 'cashflow',
    rules: [
      rule('runway', 3),
      rule('cash ?flow', 3),
      rule('cash is tight|tight on cash|short (on|of) cash|out of cash', 3),
      rule('months of (cash|runway)', 3),
      rule('make payroll|payroll (next|this) month', 3),
      rule('(late|unpaid) (payment|invoice)', 2),
      rule('burn rate', 2),
      rule('revenue (drops|dips|dries up)|lumpy revenue|seasonal', 2),
    ],
  },
  {
    topicId: 'partnerships',
    rules: [
      rule('partnerships?\\b', 3),
      rule('reseller|distributor|channel partner', 3),
      rule('publisher|exclusiv', 2),
      rule('referral', 1),
    ],
  },
];
