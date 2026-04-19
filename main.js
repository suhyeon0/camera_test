const captureState = {
    hourDeg: 0, minuteDeg: 0, secondDeg: 0,
    pivotXFrac: 0.5, pivotYFrac: 0.5,
    noseDirDeg: 0,
};

const COLORS = [
    'rgb(255, 0, 157)',
    'rgb(30, 120, 255)',
    'rgb(230, 180, 0)',
    'rgb(0, 180, 60)',
    'rgb(220, 30, 60)',
];
let colorIndex = 0;
let currentColor = COLORS[0];

function cycleColor() {
    colorIndex = (colorIndex + 1) % COLORS.length;
    currentColor = COLORS[colorIndex];
    document.documentElement.style.setProperty('--theme-color', currentColor);
}

// 시계 바늘 transform 적용 (시간 + 코 방향 합산)
function updateHandTransforms() {
    document.querySelector('#clock .second').style.transform = `rotate(${captureState.secondDeg}deg)`;
    document.querySelector('#clock .minute').style.transform = `rotate(${captureState.minuteDeg}deg)`;
    document.querySelector('#clock .hour').style.transform = `rotate(${captureState.hourDeg}deg)`;
}

// 앱 초기화
function mainInit() {
    initClock();
    updateTitle();
    initNameInput();
    initClockNumbers();

    new ResizeObserver(initClockNumbers).observe(document.querySelector('.section01'));

    document.getElementById('capture-btn').addEventListener('click', capturePhoto);
    document.querySelector('.section01').addEventListener('click', cycleColor);

    const video = document.getElementById('cameraview');
    navigator.mediaDevices.getUserMedia({ video: true })
        .then(stream => {
            video.srcObject = stream;
            video.play();
            video.addEventListener('loadeddata', () => {
                initFaceDetection(video);
                initHalftone(video);
            });
        })
        .catch(err => console.error('카메라 접근 실패:', err));
}

// 시계 초기화
function initClock() {
    function updateClock() {
        const now = new Date();
        const seconds = now.getSeconds();
        const minutes = now.getMinutes();
        const hours = now.getHours() % 12;

        captureState.hourDeg = hours * 30 + minutes * 0.5;
        captureState.minuteDeg = minutes * 6 + seconds * 0.1;
        captureState.secondDeg = seconds * 6;
        updateHandTransforms();
    }

    updateClock();
    setInterval(updateClock, 1000);
}

// 이름 입력 너비 자동 조절
function initNameInput() {
    const input = document.getElementById('name-input');
    const mirror = document.getElementById('name-mirror');

    function syncWidth() {
        mirror.textContent = input.value || input.placeholder;
        input.style.width = mirror.offsetWidth + 'px';
    }

    input.addEventListener('input', syncWidth);
    document.fonts.ready.then(syncWidth);
}

// 타이틀 시간 표시 (오전/오후 + 12시간제)
function updateTitle() {
    const hoursEl = document.getElementById('title-hours');
    if (!hoursEl) return;

    function updateTime() {
        const now = new Date();
        const h = now.getHours();
        const ampm = h < 12 ? '오전' : '오후';
        const h12 = h % 12 || 12;
        hoursEl.textContent = `${ampm} ${h12}`;
    }

    updateTime();
    setInterval(updateTime, 60000);
}

// 캠 주변 시계 숫자 배치
function initClockNumbers() {
    const container = document.getElementById('clock-numbers');
    container.innerHTML = '';
    const section = document.querySelector('.section01');
    const size = section.offsetWidth;
    const R = size / 2 + 44;

    for (let n = 1; n <= 12; n++) {
        const angle = (n * 30 - 90) * Math.PI / 180;
        const x = size / 2 + R * Math.cos(angle);
        const y = size / 2 + R * Math.sin(angle);
        const span = document.createElement('span');
        span.className = 'clock-num';
        span.dataset.num = n;
        span.textContent = n;
        span.style.left = x + 'px';
        span.style.top = y + 'px';
        container.appendChild(span);
    }
}

// 코 방향에 따라 숫자 크기 조절
function updateNumberSizes(xFrac, yFrac) {
    const noseAngle = Math.atan2(yFrac - 0.5, xFrac - 0.5);
    document.querySelectorAll('.clock-num').forEach(el => {
        const n = parseInt(el.dataset.num);
        const numAngle = (n * 30 - 90) * Math.PI / 180;
        let diff = numAngle - noseAngle;
        diff = ((diff % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        if (diff > Math.PI) diff -= 2 * Math.PI;
        const t = Math.max(0, 1 - Math.abs(diff) / (Math.PI / 3));
        el.style.fontSize = `${16 + t * 36}px`;
    });
}

// 하프톤 필터
function initHalftone(video) {
    const canvas = document.getElementById('halftone');
    const ctx = canvas.getContext('2d');
    const DOT_SIZE = 8;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    function draw() {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        for (let y = 0; y < canvas.height; y += DOT_SIZE) {
            for (let x = 0; x < canvas.width; x += DOT_SIZE) {
                const i = (y * canvas.width + x) * 4;
                const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3;
                const radius = (DOT_SIZE / 2) * (1 - brightness / 255);
                if (radius > 0.5) {
                    ctx.beginPath();
                    ctx.arc(x + DOT_SIZE / 2, y + DOT_SIZE / 2, radius, 0, Math.PI * 2);
                    ctx.fillStyle = currentColor;
                    ctx.fill();
                }
            }
        }
        requestAnimationFrame(draw);
    }
    draw();
}

// 얼굴 감지 초기화
function initFaceDetection(video) {
    const clock = document.getElementById('clock');

    const faceMesh = new FaceMesh({
        locateFile: (file) =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/${file}`
    });

    faceMesh.setOptions({
        maxNumFaces: 1,
        refineLandmarks: true,
        minDetectionConfidence: 0.3,
        minTrackingConfidence: 0.3
    });

    faceMesh.onResults(onFaceResults);

    async function processFrame() {
        await faceMesh.send({ image: video });
        requestAnimationFrame(processFrame);
    }
    processFrame();

    function onFaceResults(results) {
        if (results.multiFaceLandmarks && results.multiFaceLandmarks.length > 0) {
            const landmarks = results.multiFaceLandmarks[0];
            const noseTip = landmarks[4];

            // 캠이 좌우 반전되므로 X 좌표도 반전
            const mirroredX = 1 - noseTip.x;

            captureState.pivotXFrac = mirroredX;
            captureState.pivotYFrac = noseTip.y;

            // 코 방향 각도 (12시=0도, 시계방향)
            captureState.noseDirDeg = (
                Math.atan2(noseTip.y - 0.5, mirroredX - 0.5) * 180 / Math.PI + 90 + 360
            ) % 360;

            updateNumberSizes(mirroredX, noseTip.y);
            updateHandTransforms();

            const videoRect = video.getBoundingClientRect();
            const clockRect = clock.getBoundingClientRect();
            const scaleX = videoRect.width / video.videoWidth;
            const scaleY = videoRect.height / video.videoHeight;

            const noseX = mirroredX * video.videoWidth * scaleX + videoRect.left - clockRect.left;
            const noseY = noseTip.y * video.videoHeight * scaleY + videoRect.top - clockRect.top;

            document.querySelector('.center-dot').style.left = `${noseX}px`;
            document.querySelector('.center-dot').style.top = `${noseY}px`;

            document.querySelectorAll('.hand').forEach(hand => {
                hand.style.left = `${noseX - hand.offsetWidth / 2}px`;
                hand.style.top = `${noseY - hand.offsetHeight}px`;
            });
        }
    }
}

// 화면 전체 캡처
async function capturePhoto() {
    const video = document.getElementById('cameraview');
    const btn = document.getElementById('capture-btn');
    const input = document.getElementById('name-input');

    // input → span으로 교체 (html2canvas input 렌더링 버그 우회)
    const tempSpan = document.createElement('span');
    tempSpan.textContent = input.value || input.placeholder;
    tempSpan.style.fontSize = '42px';
    tempSpan.style.fontFamily = "'SUIT Variable', sans-serif";
    tempSpan.style.fontWeight = '500';
    tempSpan.style.color = currentColor;
    tempSpan.style.opacity = input.value ? '1' : '0.4';
    tempSpan.style.borderBottom = `2px solid ${currentColor}`;
    tempSpan.style.display = 'inline-block';
    tempSpan.style.textAlign = 'center';
    tempSpan.style.minWidth = input.offsetWidth + 'px';
    input.replaceWith(tempSpan);

    video.style.display = 'none';
    btn.style.display = 'none';

    const canvas = await html2canvas(document.body, {
        scale: window.devicePixelRatio || 1,
        useCORS: true,
        backgroundColor: getComputedStyle(document.querySelector('.container')).backgroundColor,
        height: document.body.scrollHeight,
        windowHeight: document.body.scrollHeight,
        y: 0,
    });

    tempSpan.replaceWith(input);
    video.style.display = '';
    btn.style.display = '';

    const link = document.createElement('a');
    link.download = `photo_${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
}
