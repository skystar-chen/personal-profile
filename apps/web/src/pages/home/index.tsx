import About from './components/About';
import CtaBanner from './components/CtaBanner';
import Footer from './components/Footer';
import Header from './components/Header';
import Hero from './components/Hero';
import Services from './components/Services';
import Values from './components/Values';

const Home = () => (
  <div className="min-h-screen bg-white overflow-x-hidden font-sans">
    <Header />
    <main>
      <Hero />
      <About />
      <Services />
      <Values />
      <CtaBanner />
    </main>
    <Footer />
  </div>
);

export default Home;
