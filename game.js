class BeerPong {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        
        // Table properties
        this.table = {
            x: 0,
            y: 450,
            width: this.canvas.width,
            height: 20,
            color: '#8B4513'
        };

        // Ball properties
        this.ball = {
            x: 50,
            y: 400,
            radius: 8,
            gravity: 0.5,
            velocity: { x: 0, y: 0 },
            bounceDecay: 0.7,
            isMoving: false,
            baseSpeed: 15, // Base speed for shots
            minimumSpeed: 0.5,
            resetDelay: 1000 // 1 second delay before reset
        };

        // Cup properties
        this.cups = [
            { 
                x: 600, 
                y: this.table.y - 40, 
                width: 30, 
                height: 40, 
                active: true,
                rimHeight: 5,  // Height of the cup rim
                scored: false  // Track if ball is going in
            },
            { 
                x: 650, 
                y: this.table.y - 40, 
                width: 30, 
                height: 40, 
                active: true,
                rimHeight: 5,
                scored: false
            },
            { 
                x: 700, 
                y: this.table.y - 40, 
                width: 30, 
                height: 40, 
                active: true,
                rimHeight: 5,
                scored: false
            }
        ];

        // Simplify timing meter to be just a power meter
        this.timingMeter = {
            value: 0,
            direction: 1,
            speed: 0.015,
            isActive: false,
            maxPower: 20  // Maximum power for shots
        };

        this.isAiming = true;
        this.aimLocked = false;
        this.score = 0;
        this.isSpacePressed = false;

        // Add aiming properties
        this.aim = {
            angle: -45, // Starting angle in degrees
            minAngle: -60,
            maxAngle: -30,
            speed: 2,
            direction: 1,
            isActive: true,
            trajectoryPoints: []
        };

        this.resetScheduled = false;
        this.resetReason = null;

        // Add game over popup properties
        this.gameOver = false;
        this.createGameOverPopup();

        // Add shot timer properties
        this.shotTimer = {
            duration: 4000, // 4 seconds in milliseconds
            current: 0,
            active: false,
            timeoutId: null
        };

        this.setupEventListeners();
        this.gameLoop();
    }

    createGameOverPopup() {
        // Create popup elements
        this.popup = document.createElement('div');
        this.popup.style.cssText = `
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(0, 0, 0, 0.9);
            padding: 20px 40px;
            border-radius: 10px;
            text-align: center;
            display: none;
            z-index: 1000;
            border: 2px solid #fff;
        `;

        const title = document.createElement('h2');
        title.textContent = 'Game Over!';
        title.style.color = '#fff';
        title.style.marginBottom = '20px';

        const finalScore = document.createElement('p');
        finalScore.style.color = '#fff';
        finalScore.style.marginBottom = '20px';
        finalScore.style.fontSize = '18px';
        this.finalScoreText = finalScore;

        const restartButton = document.createElement('button');
        restartButton.textContent = 'Play Again';
        restartButton.style.cssText = `
            background: #2ecc71;
            color: white;
            border: none;
            padding: 10px 20px;
            border-radius: 5px;
            cursor: pointer;
            font-size: 16px;
            transition: background 0.3s;
        `;
        restartButton.onmouseover = () => restartButton.style.background = '#27ae60';
        restartButton.onmouseout = () => restartButton.style.background = '#2ecc71';
        restartButton.onclick = () => this.restartGame();

        this.popup.appendChild(title);
        this.popup.appendChild(finalScore);
        this.popup.appendChild(restartButton);
        document.body.appendChild(this.popup);
    }

    showGameOverPopup() {
        this.finalScoreText.textContent = `Final Score: ${this.score}`;
        this.popup.style.display = 'block';
        this.gameOver = true;
    }

    hideGameOverPopup() {
        this.popup.style.display = 'none';
    }

    restartGame() {
        // Reset all game state
        this.score = 0;
        this.gameOver = false;
        
        // Reset cups
        this.cups.forEach(cup => {
            cup.active = true;
            cup.scored = false;
        });

        // Reset ball
        this.resetBall();
        
        // Hide popup
        this.hideGameOverPopup();
    }

    setupEventListeners() {
        document.addEventListener('keydown', (e) => {
            if (this.gameOver) return; // Ignore inputs if game is over
            
            if ((e.code === 'Space' || e.key === ' ' || e.keyCode === 32) && 
                !this.isSpacePressed && 
                this.isAiming) {
                e.preventDefault();
                this.isSpacePressed = true;
                this.timingMeter.isActive = true;
            }
        });

        document.addEventListener('keyup', (e) => {
            if (this.gameOver) return; // Ignore inputs if game is over
            
            if (e.code === 'Space' || e.key === ' ' || e.keyCode === 32) {
                if (this.isSpacePressed) {
                    this.isSpacePressed = false;
                    if (this.timingMeter.isActive) {
                        this.shootBall();
                    }
                }
            }
        });
    }

    calculateTrajectoryPoints() {
        this.aim.trajectoryPoints = [];
        if (!this.isAiming) return;

        const angleInRadians = this.aim.angle * Math.PI / 180;
        let simX = this.ball.x;
        let simY = this.ball.y;
        let simVelX = Math.cos(angleInRadians) * this.ball.baseSpeed;
        let simVelY = Math.sin(angleInRadians) * this.ball.baseSpeed;
        
        for (let i = 0; i < 20; i++) {
            this.aim.trajectoryPoints.push({ x: simX, y: simY });
            
            simX += simVelX;
            simY += simVelY;
            simVelY += this.ball.gravity;

            // Stop calculating after table hit
            if (simY > this.table.y - this.ball.radius) break;
        }
    }

    shootBall() {
        const angleInRadians = this.aim.angle * Math.PI / 180;
        const power = this.timingMeter.value * this.timingMeter.maxPower;
        
        this.ball.velocity.x = Math.cos(angleInRadians) * power;
        this.ball.velocity.y = Math.sin(angleInRadians) * power;
        this.ball.isMoving = true;
        this.isAiming = false;
        this.timingMeter.isActive = false;

        // Start shot timer
        this.startShotTimer();
    }

    startShotTimer() {
        this.shotTimer.active = true;
        this.shotTimer.current = 0;
        
        // Clear any existing timeout
        if (this.shotTimer.timeoutId) {
            clearTimeout(this.shotTimer.timeoutId);
        }

        // Set new timeout
        this.shotTimer.timeoutId = setTimeout(() => {
            if (this.ball.isMoving) {
                this.scheduleReset("Time's up!");
            }
        }, this.shotTimer.duration);
    }

    update() {
        if (this.gameOver) return;

        if (this.ball.isMoving) {
            // Update ball position
            this.ball.x += this.ball.velocity.x;
            this.ball.y += this.ball.velocity.y;
            
            // Apply gravity
            this.ball.velocity.y += this.ball.gravity;

            // Check table bounce
            if (this.ball.y > this.table.y - this.ball.radius) {
                this.ball.y = this.table.y - this.ball.radius;
                this.ball.velocity.y = -this.ball.velocity.y * this.ball.bounceDecay;
                this.ball.velocity.x *= 0.95; // Friction
            }

            // Check cup collisions
            let scored = false;
            this.cups.forEach(cup => {
                if (cup.active && !scored) {
                    if (this.checkCupCollision(cup)) {
                        scored = true;
                        if (cup.scored) {
                            this.score += 100;
                            cup.active = false;
                            this.scheduleReset("Scored!");
                        }
                    }
                }
            });

            // Check if ball goes off screen
            if (this.ball.x > this.canvas.width || 
                this.ball.y > this.canvas.height || 
                this.ball.x < 0 ||
                this.ball.y < 0) {
                this.scheduleReset("Out of bounds!");
            }

            // Update shot timer
            if (this.shotTimer.active) {
                this.shotTimer.current += 16.67; // Approximate for 60fps
            }
        }

        // Update timing meter
        if (this.timingMeter.isActive) {
            this.timingMeter.value += this.timingMeter.speed * this.timingMeter.direction;
            if (this.timingMeter.value >= 1 || this.timingMeter.value <= 0) {
                this.timingMeter.direction *= -1;
            }
        }

        // Update aim if active
        if (this.isAiming && !this.timingMeter.isActive) {
            this.aim.angle += this.aim.speed * this.aim.direction;
            if (this.aim.angle > this.aim.maxAngle || this.aim.angle < this.aim.minAngle) {
                this.aim.direction *= -1;
            }
            this.calculateTrajectoryPoints();
        }

        // Check if all cups are inactive
        if (this.cups.every(cup => !cup.active)) {
            this.showGameOverPopup();
        }
    }

    scheduleReset(reason) {
        if (!this.resetScheduled) {
            this.resetScheduled = true;
            this.resetReason = reason;
            
            // Clear shot timer
            if (this.shotTimer.timeoutId) {
                clearTimeout(this.shotTimer.timeoutId);
                this.shotTimer.active = false;
            }

            setTimeout(() => {
                this.resetBall();
                this.resetScheduled = false;
                this.resetReason = null;
            }, 1000); // 1 second delay before reset
        }
    }

    checkCupCollision(cup) {
        if (!cup.active || cup.scored) return false;

        const ballCenterX = this.ball.x;
        const ballCenterY = this.ball.y;
        
        // Check if ball is above the cup
        if (ballCenterY < cup.y) {
            return false;
        }

        // Check if ball is within cup's horizontal bounds
        if (ballCenterX >= cup.x && ballCenterX <= cup.x + cup.width) {
            // Check rim collision (top part of cup)
            if (ballCenterY >= cup.y && ballCenterY <= cup.y + cup.rimHeight) {
                // Ball must be moving downward to go in
                if (this.ball.velocity.y > 0) {
                    cup.scored = true;
                    return true;
                }
                // Bounce off rim if moving upward
                this.ball.velocity.y = -this.ball.velocity.y * 0.5;
                return false;
            }
        }

        // Side collisions (bounce off)
        if (ballCenterY >= cup.y && ballCenterY <= cup.y + cup.height) {
            if (Math.abs(ballCenterX - cup.x) <= this.ball.radius || 
                Math.abs(ballCenterX - (cup.x + cup.width)) <= this.ball.radius) {
                this.ball.velocity.x = -this.ball.velocity.x * 0.5;
                return false;
            }
        }

        return false;
    }

    resetBall() {
        this.ball.x = 50;
        this.ball.y = 400;
        this.ball.velocity.x = 0;
        this.ball.velocity.y = 0;
        this.ball.isMoving = false;
        this.isAiming = true;
        this.timingMeter.value = 0;
        this.timingMeter.direction = 1;
        this.timingMeter.isActive = false;
        
        // Reset shot timer
        this.shotTimer.active = false;
        this.shotTimer.current = 0;
        if (this.shotTimer.timeoutId) {
            clearTimeout(this.shotTimer.timeoutId);
        }
        
        // Reset scored flags
        this.cups.forEach(cup => {
            cup.scored = false;
        });
    }

    draw() {
        // Clear canvas
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        if (this.gameOver) {
            // Draw dimmed background
            this.ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
            this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        }

        // Draw table
        this.ctx.fillStyle = this.table.color;
        this.ctx.fillRect(this.table.x, this.table.y, this.table.width, this.table.height);

        // Draw cups
        this.cups.forEach(cup => {
            if (cup.active) {
                // Draw cup body
                this.ctx.fillStyle = '#e74c3c';
                this.ctx.fillRect(cup.x, cup.y, cup.width, cup.height);
                
                // Draw cup rim
                this.ctx.fillStyle = '#c0392b';
                this.ctx.fillRect(cup.x - 2, cup.y, cup.width + 4, cup.rimHeight);
                
                // Draw cup opening (darker inside)
                this.ctx.fillStyle = '#922b1c';
                this.ctx.fillRect(cup.x, cup.y + cup.rimHeight, cup.width, 5);
            }
        });

        // Draw ball
        this.ctx.beginPath();
        this.ctx.arc(this.ball.x, this.ball.y, this.ball.radius, 0, Math.PI * 2);
        this.ctx.fillStyle = 'white';
        this.ctx.fill();

        // Draw trajectory preview
        if (this.isAiming && !this.timingMeter.isActive) {
            this.ctx.beginPath();
            this.aim.trajectoryPoints.forEach((point, i) => {
                if (i === 0) {
                    this.ctx.moveTo(point.x, point.y);
                } else {
                    this.ctx.lineTo(point.x, point.y);
                }
            });
            this.ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
            this.ctx.setLineDash([5, 5]);
            this.ctx.stroke();
            this.ctx.setLineDash([]);
        }

        // Draw angle indicator
        if (this.isAiming && !this.timingMeter.isActive) {
            const angleText = `${Math.abs(Math.round(this.aim.angle))}°`;
            this.ctx.fillStyle = 'white';
            this.ctx.font = '16px Arial';
            this.ctx.fillText(angleText, this.ball.x + 20, this.ball.y - 20);
        }

        // Draw simplified power meter
        if (this.timingMeter.isActive) {
            const meterWidth = 200;
            const meterHeight = 20;
            const meterX = 300;
            const meterY = 50;

            // Draw meter background
            this.ctx.fillStyle = '#333';
            this.ctx.fillRect(meterX, meterY, meterWidth, meterHeight);

            // Draw meter value (simple white bar)
            this.ctx.fillStyle = '#fff';
            this.ctx.fillRect(meterX, meterY, meterWidth * this.timingMeter.value, meterHeight);

            // Draw power percentage
            this.ctx.fillStyle = 'white';
            this.ctx.font = '16px Arial';
            this.ctx.fillText(
                `Power: ${Math.round(this.timingMeter.value * 100)}%`, 
                meterX + meterWidth + 10, 
                meterY + 15
            );
        }

        // Draw score and instructions
        this.ctx.fillStyle = 'white';
        this.ctx.font = '24px Arial';
        this.ctx.fillText(`Score: ${this.score}`, 20, 40);

        // Draw reset message if scheduled
        if (this.resetScheduled) {
            this.ctx.fillStyle = 'white';
            this.ctx.font = '24px Arial';
            this.ctx.fillText(this.resetReason, 350, 200);
        }

        // Draw shot timer if active
        if (this.shotTimer.active) {
            const timeLeft = Math.max(0, Math.ceil((this.shotTimer.duration - this.shotTimer.current) / 1000));
            this.ctx.fillStyle = 'white';
            this.ctx.font = '24px Arial';
            this.ctx.fillText(`Time: ${timeLeft}s`, 20, 80);
        }

        // Update instructions
        this.ctx.fillStyle = 'white';
        this.ctx.font = '20px Arial';
        if (this.isAiming && !this.timingMeter.isActive) {
            this.ctx.fillText('Press SPACE to set power', 300, 100);
        } else if (this.timingMeter.isActive) {
            this.ctx.fillText('Release SPACE to shoot!', 300, 100);
        }
    }

    gameLoop = () => {
        this.update();
        this.draw();
        requestAnimationFrame(this.gameLoop);
    }
}

// Start the game when the window loads
window.onload = () => {
    new BeerPong();
}; 