import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';

import { BasicInfoSection } from './_components/BasicInfoSection';
import { EducationSection } from './_components/EducationSection';
import { ExperienceSection } from './_components/ExperienceSection';
import Footer from './_components/Footer';
import Header from './_components/Header';
import { Hero } from './_components/Hero';
import { ProjectsSection } from './_components/ProjectsSection';
import { SelfEvaluationSection } from './_components/SelfEvaluationSection';
import { SkillsSection } from './_components/SkillsSection';

import type { ResumeProfile } from '@personal-profile/shared';

import request, { type RequestError } from '@/api/request';

/** 页面加载阶段 */
type LoadState =
  | { phase: 'loading' }
  | { phase: 'error'; error: RequestError }
  | { phase: 'ready'; data: ResumeProfile };

/** 个人简介主页：加载 GET /api/profile 并按九区块呈现 */
const ProfileHomePage = () => {
  const [state, setState] = useState<LoadState>({ phase: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);

  // 首次加载与重试共用的取数 effect：setState 均发生在 await 之后的异步回调（事件外部路径），
  // 满足 react-hooks/set-state-in-effect 规则（effect 体内无同步 setState）
  useEffect(() => {
    let cancelled = false;

    request
      .get<ResumeProfile>('/profile')
      .then(({ data }) => {
        if (!cancelled) {
          setState({ phase: 'ready', data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ phase: 'error', error: error as RequestError });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /** 重试：递增 key 触发 effect 重新取数（点击触发） */
  const retry = () => {
    setState({ phase: 'loading' });
    setReloadKey((key) => key + 1);
  };

  if (state.phase === 'loading') {
    return <PageLoading />;
  }

  if (state.phase === 'error') {
    return <PageError message={state.error.message} onRetry={retry} />;
  }

  const { data } = state;

  return (
    <div
      className="min-h-screen flex flex-col relative overflow-x-clip"
      style={{
        // 页面级连续环境光：多个大范围径向柔光按整页百分比分布，跨越所有区块连续过渡，
        // 取代原先每个区块各自叠加的径向光斑（避免区块边界处光斑重复起止形成横向分割线）
        background: [
          'radial-gradient(ellipse 64% 34% at 12% 14%, rgba(181, 227, 255, 0.32) 0%, rgba(181, 227, 255, 0) 70%)',
          'radial-gradient(ellipse 54% 30% at 88% 34%, rgba(133, 211, 255, 0.20) 0%, rgba(133, 211, 255, 0) 72%)',
          'radial-gradient(ellipse 58% 32% at 18% 58%, rgba(181, 227, 255, 0.26) 0%, rgba(181, 227, 255, 0) 72%)',
          'radial-gradient(ellipse 52% 30% at 84% 82%, rgba(133, 211, 255, 0.18) 0%, rgba(133, 211, 255, 0) 72%)',
          'var(--color-bg-page)',
        ].join(', '),
      }}
    >
      <Header />
      <main className="flex-1">
        <Hero basicInfo={data.basicInfo} jobIntention={data.jobIntention} />
        <BasicInfoSection basicInfo={data.basicInfo} jobIntention={data.jobIntention} />
        <SkillsSection skills={data.skills} />
        <ExperienceSection workExperience={data.workExperience} />
        <ProjectsSection projects={data.projects} />
        <EducationSection education={data.education} />
        <SelfEvaluationSection selfEvaluation={data.selfEvaluation} basicInfo={data.basicInfo} />
      </main>
      <Footer />
    </div>
  );
};

/** 首屏加载过渡动画（spec：数据加载与呈现 / 加载过渡） */
function PageLoading() {
  return (
    <div
      className="min-h-screen flex-center flex-col gap-6"
      style={{ background: 'var(--sky-50)' }}
    >
      <motion.div
        className="w-14 h-14 rounded-full border-4"
        style={{ borderColor: 'var(--sky-200)', borderTopColor: 'var(--sky-600)' }}
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 0.9, ease: 'linear' }}
      />
      <motion.p
        className="text-lg tracking-wide"
        style={{ color: 'var(--sky-700)' }}
        animate={{ opacity: [0.4, 1, 0.4] }}
        transition={{ repeat: Infinity, duration: 1.6 }}
      >
        正在加载个人简介…
      </motion.p>
    </div>
  );
}

/** 请求失败错误态（spec：接口请求失败场景） */
function PageError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      className="min-h-screen flex-center flex-col gap-5 px-6 text-center"
      style={{ background: 'var(--sky-50)' }}
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl bg-white px-10 py-8 shadow-lg"
      >
        <p className="text-5xl mb-4">⚠️</p>
        <p className="text-lg font-medium mb-2" style={{ color: 'var(--color-text-main)' }}>
          简历数据加载失败
        </p>
        <p className="text-sm mb-6" style={{ color: 'var(--color-text-sub)' }}>
          {message}
        </p>
        <motion.button
          whileHover={{ scale: 1.03, y: -1 }}
          whileTap={{ scale: 0.97 }}
          onClick={onRetry}
          className="btn-primary px-8"
        >
          重试
        </motion.button>
      </motion.div>
    </div>
  );
}

export default ProfileHomePage;
