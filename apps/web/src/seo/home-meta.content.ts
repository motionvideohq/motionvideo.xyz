import { t } from "intlayer";
import type { Dictionary } from "intlayer";

// The landing page's (`/`) title and description, also the site's WebSite
// JSON-LD description on every page; small on its own so that head doesn't
// pull in the landing's copy.
export default {
  key: "home-meta",
  content: {
    title: t({
      en: "The motion layer for agents",
      es: "La capa de motion para agentes",
      fr: "La couche motion pour les agents",
      zh: "面向智能体的动效层",
      ko: "에이전트를 위한 모션 레이어",
      ja: "エージェントのためのモーションレイヤー",
      de: "Die Motion-Ebene für Agents",
      pt: "A camada de motion para agentes",
      ru: "Моушн-слой для агентов",
    }),
    description: t({
      en: "Set your brand and motion taste once, save them as a Motion Kit, and every launch, feature and changelog video your coding agent makes follows it.",
      es: "Define una vez tu marca y tu gusto en motion, guárdalos como Motion Kit y cada vídeo de lanzamiento, funcionalidad o novedades que haga tu agente de código lo seguirá.",
      fr: "Définissez une fois votre marque et vos goûts en motion, enregistrez-les comme Motion Kit, et chaque vidéo de lancement, de fonctionnalité ou de changelog créée par votre agent de code les suit.",
      zh: "只需设定一次品牌和动效偏好，保存为 Motion Kit，编程智能体制作的每个发布、新功能和更新日志视频都会遵循它。",
      ko: "브랜드와 모션 취향을 한 번만 정해 Motion Kit로 저장하면, 코딩 에이전트가 만드는 모든 런칭·기능·변경 사항 영상이 그대로 따릅니다.",
      ja: "ブランドとモーションの好みを一度決めて Motion Kit として保存すれば、コーディングエージェントが作るローンチ、新機能、更新情報の動画がすべてそれに従います。",
      de: "Lege Marke und Motion-Geschmack einmal fest, speichere sie als Motion Kit, und jedes Launch-, Feature- und Changelog-Video deines Coding-Agents folgt ihm.",
      pt: "Define uma vez a tua marca e o teu gosto em motion, guarda-os como Motion Kit e cada vídeo de lançamento, funcionalidade ou novidades que o teu agente de código fizer segue-o.",
      ru: "Задайте бренд и моушн-вкус один раз, сохраните их как Motion Kit, и каждое видео о запуске, функции или изменениях, которое делает ваш кодинг-агент, будет им следовать.",
    }),
  },
} satisfies Dictionary;
