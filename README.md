# VanguardBulwark · 先锋壁垒

原创网页路线塔防游戏。玩家在固定路线周围部署五类防御塔，抵御八级敌军并守住核心。

## 当前内容

- 三张原创地图，共四十五个确定性波次
- 五种三级防御塔：连射、炮击、寒霜、穿甲、增幅
- 八种敌军及护盾、重甲、骑士双阶段和最终 Boss 三阶段
- 建造、升级、出售、四种目标优先级、障碍物和提前开波奖励
- 一至三星通关、顺序解锁和浏览器本地存档
- 桌面与移动端横屏响应式操作

完整产品和技术规格见 [docs/requirements.md](docs/requirements.md)。

## 本地开发

~~~bash
npm install
npm run dev
~~~

开发地址：`http://localhost:4174/VanguardBulwark/`

## 验证

~~~bash
npm run lint
npm run test
npm run test:e2e
npm run build
~~~

生产构建输出到 `website/`，部署基础路径为 `/VanguardBulwark/`。
