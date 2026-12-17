import { motion } from 'framer-motion';
import { useState, useEffect, ReactNode } from 'react';
import { Plane, Users, Globe, Clock } from 'lucide-react';
import bg from '../../images/plane_.png';

interface LayoutProps {
  children: ReactNode;
}

const Layout = ({ children }: LayoutProps) => {
  const [currentStat, setCurrentStat] = useState(0);


  const stats = [
    // { icon: Plane, number: "10M+", label: "Happy Travelers" },
    { icon: Globe, number: "150+", label: "Destinations" },
    { icon: Clock, number: "24/7", label: "Support" }
  ];

  // Rotate stats every 3 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentStat((prev) => (prev + 1) % stats.length);
    }, 3000);
    return () => clearInterval(interval);
  }, []);

  const FloatingIcon = ({ icon: Icon, delay }: { icon: any, delay: number }) => (
    <motion.div
      initial={{ y: 0, opacity: 0.3 }}
      animate={{ y: [-10, 10, -10], opacity: [0.3, 0.6, 0.3] }}
      transition={{
        duration: 4,
        delay,
        repeat: Infinity,
        ease: "easeInOut"
      }}
      className="absolute text-white/20 text-6xl"
    >
      <Icon />
    </motion.div>
  );

  return (
    <div className="flex min-h-full bg-gradient-to-br from-indigo-900 via-blue-900 to-purple-900 relative overflow-hidden">
      {/* Animated Background Elements */}
      <div className="absolute inset-0">
        <FloatingIcon icon={Plane} delay={0} />
        <div className="absolute top-20 right-20">
          <FloatingIcon icon={Globe} delay={1} />
        </div>
        <div className="absolute bottom-20 left-20">
          <FloatingIcon icon={Users} delay={2} />
        </div>
      </div>

      {/* Animated Particles */}
      <div className="absolute inset-0">
        {[...Array(20)].map((_, i) => (
          <motion.div
            key={i}
            className="absolute w-1 h-1 bg-white/20 rounded-full"
            initial={{
              x: Math.random() * (typeof window !== 'undefined' ? window.innerWidth : 1000),
              y: Math.random() * (typeof window !== 'undefined' ? window.innerHeight : 1000),
            }}
            animate={{
              x: Math.random() * (typeof window !== 'undefined' ? window.innerWidth : 1000),
              y: Math.random() * (typeof window !== 'undefined' ? window.innerHeight : 1000),
            }}
            transition={{
              duration: Math.random() * 15 + 10,
              repeat: Infinity,
              ease: "linear",
            }}
          />
        ))}
      </div>

      {/* Left Panel - Brand Content */}
      <motion.div
        // initial={{ opacity: 0, x: -100 }}
        // animate={{ opacity: 1, x: 0 }}
        // transition={{ duration: 0.8 }}
        className="hidden md:flex w-1/2 flex-col items-center justify-center p-12 relative z-10"
      >
        {/* Logo and Title */}
        <motion.div
          className="text-center mb-8"
          whileHover={{ scale: 1.02 }}
        >
          <motion.h1
            className="text-6xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-white via-blue-200 to-purple-200 mb-4"
            animate={{
              backgroundPosition: ["0% 50%", "100% 50%", "0% 50%"]
            }}
            transition={{ duration: 5, repeat: Infinity }}
          >
            SimplyFly
          </motion.h1>
          <motion.p
            className="text-xl text-white/80 max-w-md"
          >
            Fast permits. Smooth flights. Premium service.
          </motion.p>
        </motion.div>

        {/* Animated Stats */}
        <motion.div
          className="grid grid-cols-2 gap-8 mb-8"
          // initial={{ opacity: 0 }}
          // animate={{ opacity: 1 }}
          // transition={{ delay: 1 }}
        >
          {stats.map((stat, index) => {
            const Icon = stat.icon;
            return (
              <motion.div
                key={index}
                className={`text-center cursor-pointer transition-all duration-500 ${currentStat === index
                  ? 'scale-110 text-blue-300 drop-shadow-lg'
                  : 'text-white/70 hover:text-white'
                  }`}
                whileHover={{ scale: 1.1, y: -5 }}
                onClick={() => setCurrentStat(index)}
              >
                <motion.div
                  className="mb-2"
                  animate={currentStat === index ? { rotateY: 360 } : {}}
                  transition={{ duration: 0.8 }}
                >
                  <Icon className="w-8 h-8 mx-auto" />
                </motion.div>
                <div className="text-2xl font-bold">{stat.number}</div>
                <div className="text-sm">{stat.label}</div>
              </motion.div>
            );
          })}
        </motion.div>

        {/* Floating Plane */}
        {/* <motion.div
          className="relative"
          whileHover={{ scale: 1.1, rotateY: 15 }}
          transition={{ type: "spring", stiffness: 300 }}
        >
          <motion.div
            className="w-80 h-60 bg-gradient-to-br from-white/10 to-white/5 rounded-3xl backdrop-blur-sm border border-white/20 flex items-center justify-center"
            animate={{
              y: [0, -10, 0],
              rotateZ: [0, 1, 0, -1, 0]
            }}
            transition={{
              y: { repeat: Infinity, duration: 4, ease: 'easeInOut' },
              rotateZ: { repeat: Infinity, duration: 6, ease: 'easeInOut' }
            }}
          >
            <Plane className="w-32 h-32 text-white/30" />
          </motion.div>
        </motion.div> */}
        <motion.img src={bg} alt="Airline Visual" className="w-64 md:w-80" animate={{ y: [0, -10, 0] }} transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut' }} />
      </motion.div>

      {/* Right Panel - Login/Signup Form */}
      {children}
    </div>
  );
};

export default Layout;