import { insert, t } from "intlayer";
import type { Dictionary } from "intlayer";

// The release brief count on /kit and /dashboard/skill
// (src/components/kit/brief-usage.tsx). "CI" is personal tokens.
export default {
  key: "brief-usage",
  content: {
    line: t({
      en: insert(
        "Briefs this month: {{total}} (MCP {{mcp}} · CI {{token}} · editor {{editor}})"
      ),
      es: insert(
        "Briefs este mes: {{total}} (MCP {{mcp}} · CI {{token}} · editor {{editor}})"
      ),
      fr: insert(
        "Briefs ce mois-ci : {{total}} (MCP {{mcp}} · CI {{token}} · éditeur {{editor}})"
      ),
      zh: insert(
        "本月简报：{{total}}（MCP {{mcp}} · CI {{token}} · 编辑器 {{editor}}）"
      ),
      ko: insert(
        "이번 달 브리프: {{total}}(MCP {{mcp}} · CI {{token}} · 편집기 {{editor}})"
      ),
      ja: insert(
        "今月のブリーフ：{{total}}（MCP {{mcp}} · CI {{token}} · エディター {{editor}}）"
      ),
      de: insert(
        "Briefs diesen Monat: {{total}} (MCP {{mcp}} · CI {{token}} · Editor {{editor}})"
      ),
      pt: insert(
        "Briefs este mês: {{total}} (MCP {{mcp}} · CI {{token}} · editor {{editor}})"
      ),
      ru: insert(
        "Брифов в этом месяце: {{total}} (MCP {{mcp}} · CI {{token}} · редактор {{editor}})"
      ),
    }),
    hint: t({
      en: "Release briefs your agents, personal tokens and the kit editor asked for since the 1st (UTC). No limit; up to 30 a minute.",
      es: "Briefs de lanzamiento que pidieron tus agentes, tus tokens personales y el editor del kit desde el día 1 (UTC). Sin límite; hasta 30 por minuto.",
      fr: "Briefs de sortie demandés par vos agents, vos jetons personnels et l’éditeur de kit depuis le 1er (UTC). Sans limite ; jusqu’à 30 par minute.",
      zh: "自本月 1 日（UTC）起，你的智能体、个人令牌和 Kit 编辑器请求的发布简报。不限总量；每分钟最多 30 次。",
      ko: "이번 달 1일(UTC)부터 에이전트, 개인 토큰, 키트 편집기가 요청한 릴리스 브리프입니다. 총량 제한은 없으며 분당 최대 30회입니다.",
      ja: "今月1日（UTC）以降に、エージェント、個人トークン、キットエディターが依頼したリリースブリーフです。上限はなく、1分あたり最大30件です。",
      de: "Release-Briefs, die deine Agents, persönlichen Tokens und der Kit-Editor seit dem 1. (UTC) angefordert haben. Kein Limit; bis zu 30 pro Minute.",
      pt: "Briefs de lançamento pedidos pelos teus agentes, tokens pessoais e editor do kit desde o dia 1 (UTC). Sem limite; até 30 por minuto.",
      ru: "Брифы релизов, запрошенные вашими агентами, персональными токенами и редактором кита с 1-го числа (UTC). Без лимита; до 30 в минуту.",
    }),
  },
} satisfies Dictionary;
