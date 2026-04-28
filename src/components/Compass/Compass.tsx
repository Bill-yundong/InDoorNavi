import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { angleToBearing, shortestAngleDiff } from '../../utils/geometry';
import './Compass.css';

export interface CompassProps {
  heading: number;
  onHeadingClick?: () => void;
  showNavigation?: boolean;
  targetBearing?: number;
  size?: number;
  disabled?: boolean;
}

const DIRECTIONS = [
  { label: '北', angle: 0, short: 'N' },
  { label: '东北', angle: 45, short: 'NE' },
  { label: '东', angle: 90, short: 'E' },
  { label: '东南', angle: 135, short: 'SE' },
  { label: '南', angle: 180, short: 'S' },
  { label: '西南', angle: 225, short: 'SW' },
  { label: '西', angle: 270, short: 'W' },
  { label: '西北', angle: 315, short: 'NW' },
];

function getSmoothRotation(current: number, target: number, smoothness: number = 0.1): number {
  const diff = shortestAngleDiff(current, target);
  return current + diff * smoothness;
}

export function Compass({
  heading,
  onHeadingClick,
  showNavigation = false,
  targetBearing,
  size = 64,
  disabled = false,
}: CompassProps) {
  const [displayHeading, setDisplayHeading] = useState(heading);
  const [isAnimating, setIsAnimating] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const animationRef = useRef<number | null>(null);
  const targetRef = useRef(heading);

  targetRef.current = heading;

  useEffect(() => {
    const animate = () => {
      setDisplayHeading((prev) => {
        const next = getSmoothRotation(prev, targetRef.current, 0.15);
        const diff = Math.abs(shortestAngleDiff(prev, next));
        setIsAnimating(diff > 0.001);
        return next;
      });
      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, []);

  const bearing = useMemo(() => {
    return angleToBearing(displayHeading);
  }, [displayHeading]);

  const cardinalDirection = useMemo(() => {
    const b = bearing;
    const index = Math.round(b / 45) % 8;
    return DIRECTIONS[index];
  }, [bearing]);

  const targetAngleDiff = useMemo(() => {
    if (targetBearing === undefined) return null;
    const targetRad = (targetBearing * Math.PI) / 180;
    return shortestAngleDiff(displayHeading, targetRad);
  }, [displayHeading, targetBearing]);

  const compassRotation = useMemo(() => {
    return (displayHeading * 180) / Math.PI;
  }, [displayHeading]);

  const innerSize = size * 0.85;
  const tickSize = innerSize * 0.1;
  const centerSize = innerSize * 0.15;

  return (
    <motion.div
      className={`compass-container ${disabled ? 'disabled' : ''} ${isAnimating ? 'animating' : ''}`}
      style={{ width: size, height: size }}
      whileHover={{ scale: disabled ? 1 : 1.05 }}
      whileTap={{ scale: disabled ? 1 : 0.95 }}
      onClick={onHeadingClick}
      onMouseEnter={() => !disabled && setShowDetails(true)}
      onMouseLeave={() => setShowDetails(false)}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <radialGradient id="compassBackground" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(26, 26, 46, 0.95)" />
            <stop offset="100%" stopColor="rgba(15, 52, 96, 0.95)" />
          </radialGradient>
          <filter id="compassGlow">
            <feGaussianBlur stdDeviation="2" result="coloredBlur" />
            <feMerge>
              <feMergeNode in="coloredBlur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle
          cx={size / 2}
          cy={size / 2}
          r={size / 2 - 2}
          fill="url(#compassBackground)"
          stroke="rgba(255, 255, 255, 0.15)"
          strokeWidth="2"
        />

        <g transform={`translate(${size / 2}, ${size / 2}) rotate(${-compassRotation})`}>
          {DIRECTIONS.map((dir, index) => {
            const angle = (dir.angle * Math.PI) / 180;
            const isCardinal = index % 2 === 0;
            const tickLength = isCardinal ? tickSize * 1.3 : tickSize * 0.7;
            const innerRadius = (innerSize / 2) - tickLength;
            const outerRadius = innerSize / 2;

            const startX = Math.cos(angle) * innerRadius;
            const startY = Math.sin(angle) * innerRadius;
            const endX = Math.cos(angle) * outerRadius;
            const endY = Math.sin(angle) * outerRadius;

            return (
              <g key={dir.short}>
                <line
                  x1={startX}
                  y1={startY}
                  x2={endX}
                  y2={endY}
                  stroke={isCardinal ? 'rgba(255, 255, 255, 0.8)' : 'rgba(255, 255, 255, 0.4)'}
                  strokeWidth={isCardinal ? 2 : 1}
                  strokeLinecap="round"
                />
                {isCardinal && (
                  <text
                    x={Math.cos(angle) * (outerRadius - 10)}
                    y={Math.sin(angle) * (outerRadius - 10)}
                    fill="rgba(255, 255, 255, 0.9)"
                    fontSize={size * 0.08}
                    fontWeight="bold"
                    textAnchor="middle"
                    dominantBaseline="middle"
                  >
                    {dir.short}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        <g transform={`translate(${size / 2}, ${size / 2}) rotate(${-compassRotation})`}>
          <motion.polygon
            points={`0,${-(innerSize / 2 - tickSize - 8)} ${-centerSize / 2},0 ${centerSize / 2},0`}
            fill="#e94560"
            filter="url(#compassGlow)"
            animate={{
              opacity: isAnimating ? 1 : 0.9,
            }}
            transition={{ duration: 0.2 }}
          />
          <motion.polygon
            points={`0,${innerSize / 2 - tickSize - 8} ${-centerSize / 2},0 ${centerSize / 2},0`}
            fill="rgba(255, 255, 255, 0.8)"
          />
        </g>

        {showNavigation && targetAngleDiff !== null && (
          <g transform={`translate(${size / 2}, ${size / 2})`}>
            <motion.path
              d={`M 0 ${-(innerSize / 2 - tickSize - 20)} L ${-6} ${-(innerSize / 2 - tickSize - 12)} L 6 ${-(innerSize / 2 - tickSize - 12)} Z`}
              fill="#00d9ff"
              transform={`rotate(${(targetAngleDiff * 180) / Math.PI})`}
              animate={{
                opacity: [0.5, 1, 0.5],
              }}
              transition={{
                duration: 1.5,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              filter="url(#compassGlow)"
            />
          </g>
        )}

        <circle
          cx={size / 2}
          cy={size / 2}
          r={centerSize / 2}
          fill="#1a1a2e"
          stroke="rgba(255, 255, 255, 0.3)"
          strokeWidth="2"
        />
      </svg>

      <AnimatePresence>
        {showDetails && (
          <motion.div
            className="compass-details"
            initial={{ opacity: 0, y: 10, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.9 }}
            transition={{ duration: 0.2 }}
          >
            <div className="compass-bearing">
              {Math.round(bearing)}°
            </div>
            <div className="compass-direction">
              {cardinalDirection.label}
            </div>
            {showNavigation && targetAngleDiff !== null && (
              <div className="compass-navigation-hint">
                目标方向: {Math.round((targetAngleDiff * 180) / Math.PI) > 0 ? '右转' : '左转'}
                {Math.abs(Math.round((targetAngleDiff * 180) / Math.PI))}°
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
