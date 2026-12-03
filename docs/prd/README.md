# 保温包 AI 电商套图 Agent PRD

状态：待产品评审  
版本：Draft 1  
更新时间：2026-12-03

## 阅读顺序

1. [PRD-01 产品定义与范围](./PRD-01-产品定义与范围.md)
2. [PRD-02 已确认决策](./PRD-02-已确认决策.md)
3. [PRD-03 用户角色与权限](./PRD-03-用户角色与权限.md)
4. [PRD-04 核心业务流程](./PRD-04-核心业务流程.md)
5. [PRD-05 页面与交互规格](./PRD-05-页面与交互规格.md)
6. [PRD-06 商品资料、语音与提示词](./PRD-06-商品资料语音与提示词.md)
7. [PRD-07 保温包装图模板](./PRD-07-保温包装图模板.md)
8. [PRD-08 生成任务与异常](./PRD-08-生成任务与异常.md)
9. [PRD-09 历史记录与后台](./PRD-09-历史记录与后台.md)
10. [PRD-10 非功能需求](./PRD-10-非功能需求.md)
11. [PRD-11 验收标准与测试场景](./PRD-11-验收标准与测试场景.md)

## 评审辅助

- [产品研究与电商素材规范](../research/01-产品研究与电商素材规范.md)
- [项目文档总入口](../README.md)

## 当前产品默认

首版是本地 Docker 应用。用户通过浏览器打开本机应用界面，Web、API、Worker、PostgreSQL 和 MinIO 共同运行在 Docker Compose 中。

HTTP 是应用内部通信协议。浏览器访问本机 Web 应用，Web 调用本地同源 API，API 和 Worker 访问数据库、对象存储和火山引擎。

## 派生 Specs

工程规格从本 PRD 派生到 `docs/prd/specs/`。每个模块保存自己的 `spec.md` 和 `tickets/`：

- [SPEC-00 工程基线与跨模块契约](./specs/00-platform/spec.md)
- [SPEC-01 账号、权限与后台](./specs/01-account-admin/spec.md)
- [SPEC-02 商品录入](./specs/02-product-intake/spec.md)
- [SPEC-03 生成流水线](./specs/03-generation-pipeline/spec.md)
- [SPEC-04 Web App](./specs/04-web-app/spec.md)

完整的 PRD、Spec 和 Ticket 对应关系见 [Specs 索引](./specs/README.md)。
