import type { ResumeProfile } from '@personal-profile/shared';

/**
 * 陈星星简历种子数据 —— 数据源：个人最新简历信息。
 * 供 seed.ts 写入或同步 profile 表的默认记录（id='default'）。
 */
export const RESUME_PROFILE: ResumeProfile = {
  basicInfo: {
    name: '陈星星',
    gender: '男',
    age: 28,
    birthYear: '1998',
    education: '本科',
    major: '软件工程',
    workYears: 5,
    address: '深圳市宝安区',
    hometown: '江西省赣州市兴国县',
    email: '18296712438@163.com',
    phone: '18296712438',
  },
  jobIntention: {
    position: '前端开发工程师',
    city: '深圳',
  },
  skills: [
    {
      text: '熟练使用 JavaScript(TypeScript)/HTML/CSS，熟悉 ES6/HTML5/CSS3 新增特性的使用',
      dimension: 'language',
    },
    { text: '熟练使用 Sass/Scss、Less、Stylus 等 CSS 预编译语言', dimension: 'language' },
    {
      text: '熟练使用 React(Redux/Mobx/useModel/Hooks)、Vue2/3(Pinia/Vuex/VueRouter) 框架开发 PC 端和移动端项目，熟悉基于 React 的全栈框架 Next.js',
      dimension: 'framework',
    },
    { text: '熟练使用 React hooks 库，如 ahooks、UmiJS 提供的 hooks', dimension: 'framework' },
    {
      text: '熟练使用 ant-design-pro 项目、ant-design、tea-design、vant、element-ui、layui 等 PC 和移动端 UI 组件库，以及 Storybook.js UI 组件包管理框架',
      dimension: 'framework',
    },
    { text: '熟悉 formily 表单技术与低代码的使用', dimension: 'framework' },
    { text: '熟练使用 Echarts/Recharts/Antd Charts 数据可视化', dimension: 'visualization' },
    {
      text: '熟练使用文件上传、下载（csv/excel/pdf）、预览功能，月报及发送邮件功能',
      dimension: 'visualization',
    },
    { text: '熟练使用 tinymce/wangeditor 等富文本插件', dimension: 'visualization' },
    {
      text: '熟悉使用前端构建工具 webpack、vite、rollup、gulp，npm 发包管理，熟悉 npm/yarn/pnpm 的使用',
      dimension: 'engineering',
    },
    { text: '熟练使用 ajax 技术，axios/fetch/JQ 的 ajax 的独立封装使用', dimension: 'engineering' },
    { text: '熟练使用 web socket/web worker 技术开发', dimension: 'engineering' },
    { text: '熟悉 Eslint、Biome 代码格式规范工具，形成良好的编码风格', dimension: 'engineering' },
    { text: '熟悉使用微信小程序开发，uni-app/taro 开发', dimension: 'multi-platform' },
    {
      text: '熟悉服务端 PHP/Nodejs 语言的使用，有 Java、Jsp、Android 基础，了解 MySql、mongodb、SqlServer 数据库操作',
      dimension: 'multi-platform',
    },
  ],
  workExperience: [
    {
      company: '深圳人瑞人力资源服务有限公司（货拉拉驻场）',
      position: '前端开发工程师',
      period: '2024.06 - 2024.12',
      description:
        '负责货拉拉内部各系统及需求的开发，覆盖行政、考勤、人事管理、流程中心、有货系统等办公平台。',
    },
    {
      company: '中电金信软件（上海）有限公司深圳分公司',
      position: '前端开发工程师',
      period: '2021.11 - 2024.03',
      description:
        '负责 DataBrain（数据大脑）系统中 G-POP（管理看板）系统开发，使用 qiankun 微前端构建子应用并开发维护；独立负责项目内各迭代需求评审、开发及分配，部署构建到不同环境联调、测试及发版，稳定交付；参与 Home（主页）、Dashboard（经分）、Intelligence（情报）系统开发，涉及 PC 与移动端开发及重构改版。',
    },
    {
      company: '深圳小河狸科技有限公司',
      position: '前端开发工程师',
      period: '2020.03 - 2021.10',
      description:
        '负责公司建筑工程系统的设计及改进，开发拓展建筑系统的新需求；对外接项目功能模块的封装开发、页面开发、功能打包提交、项目整合与流程记录撰写。',
    },
  ],
  projects: [
    {
      name: '依时货拉拉系统',
      summary: '货拉拉公司内部各类型办公平台，如行政/流程中心/EHR/考勤/绩效/有货',
      period: '2024.06 - 2025.01',
      modules: '各系统 PC 端开发、动态表单低代码平台维护、移动端适配',
      technologies: [
        'Ant Design Pro 脚手架（React）+ Ant Design 组件库',
        'Recharts / Ant Design Charts 数据可视化',
        'Formily 动态表单技术',
        'Storybook.js UI 组件管理',
        'Cropper.js 图片裁剪上传、Canvas 转图片切片上传、SVG',
        'react-use-websocket（运动会大屏实时成绩页面）',
        'i18n 国际化；移动端 Vue + Vant',
      ],
    },
    {
      name: 'DataBrain（数据大脑）',
      summary: '海内外大型综合游戏数据分析平台（PC 前台/PC 后台管理端/移动端/小程序端）',
      period: '2021.11 - 2024.04',
      modules:
        '独立管理并开发 G-POP（管理看板）系统：游戏信息录入编辑、发行及阶段管理、经营情况与工作室情况呈现；参与 Home、Dashboard/Datalab、Intelligence 模块开发',
      technologies: [
        'React + UmiJS + DvaJS，UI 库 Tea-Design，函数组件及 Hooks 写法',
        '移动端 Taro 框架适配',
        'Node.js + koa2：Puppeteer 无头浏览器生成月报（截图组装 HTML 模板后邮件发送）',
        'echarts 数据可视化；cos-js-sdk-v5 腾讯云文件上传/下载/预览（封装 useCos hook）',
        'html2canvas + jspdf 前端 PDF 下载；csv/excel 文件流下载',
        '封装组件库：ScheduleCalendar 日历、BulletChart 子弹图、Gantable 甘特图、TextOverflowProcessor 文案折叠（已发布 npm：text-overflow-processor-react）',
        'redux-undo 数据状态维护；npm 发包管理',
      ],
    },
    {
      name: '加多宝小程序',
      summary: '加多宝官方购物平台小程序商城',
      period: '2021.07 - 2021.10',
      modules: '商品展示列表、购物车、结算、地址管理、结算优惠券使用、发票选择',
      technologies: [
        'uni-app + vant-weapp 组件库',
        '封装 Axios 请求（token 携带、状态显示、请求过渡动画）',
        'onReachBottom 上拉触底加载、onPageScroll 滚动监听与页面缓存',
        '微信 API：openSetting 地址授权、chooseAddress 导入收货地址、chooseLocation 内置地图选址',
        'setStorageSync 本地储存管理登录态与默认地址，全局 globalData 状态管理与登录拦截',
      ],
    },
    {
      name: '宠老板',
      summary: '宠物商品后台管理，录入商品上架，定制商家自己的宠物销售平台',
      period: '2021.02 - 2021.06',
      modules: '商品添加栏、商品促销栏、商品列表栏、商品分类栏、广告商品管理',
      technologies: [
        'React + ant-design',
        '封装 RouteView 组件：route.js 规则（嵌套路由/路由元信息）渲染 Route 与 Redirect',
        '商品检索智能填充：数据防抖减少无效请求，配合 PureComponent',
        'Redux 状态管理（Provider + connect）分批请求数据、dispatch 检索筛选；withRouter 传参跳转',
      ],
    },
    {
      name: '三一金融',
      summary: '提供汽车金融咨询及相关金融服务',
      period: '2020.03 - 2020.12',
      modules: '贷款指南、产品介绍、客服功能调用',
      technologies: [
        'Vue 技术框架，hash 模式路由',
        'router-link 声明式导航 + 编程式路由跳转（query 传参、$route 拿 id 拉取产品数据）',
        'filter 过滤器、computed 计算属性、watch 侦听规范数据展示',
        'Axios 封装、vue.config.js proxy 代理、keep-alive 缓存路由组件',
      ],
    },
  ],
  education: {
    school: '江西理工大学',
    period: '2023.02 - 2025.07',
    major: '软件工程',
    degree: '本科',
    courses: [
      'C/C++程序设计',
      'Java语言程序设计',
      '数据结构',
      '操作系统',
      '数据库设计',
      '编译原理',
      '软件工程',
      'Android开发',
      'Linux系统编程',
      'Web技术与应用',
      '算法分析与设计',
      '工程数学',
      '离散数学',
    ],
  },
  selfEvaluation:
    '对程序设计抱追求完美的心态，熟悉产品开发步骤，拥有较强的产品设计、需求分析、交互设计能力，能独立完成项目的开发工作；善于沟通，贴切用户的设计思想，对新技术保持好奇敏感的学习态度；与团队相处融洽，互助进取，渴望不断地提升自我。',
};
