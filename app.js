const App = {
    // --- STATE ---
    state: {
        selectedImage: null,
        isWorkerReady: false,
        tesseractWorker: null,
        installPromptEvent: null,
    },

    // --- DOM ELEMENTS ---
    elements: {
        container: document.querySelector('.container'),
        imageInput: document.getElementById('image-input'),
        fileLabel: document.querySelector('.file-label'),
        previewImg: document.getElementById('preview-img'),
        processedImagePreview: document.getElementById('processed-image-preview'),
        processedPreviewImg: document.getElementById('processed-preview-img'),
        extractBtn: document.getElementById('extract-btn'),
        progressDiv: document.getElementById('progress'),
        statusP: document.getElementById('status'),
        progressBar: document.getElementById('progress-bar'),
        resultDiv: document.getElementById('result'),
        resultText: document.getElementById('result-text'),
        copyBtn: document.getElementById('copy-btn'),
        clearBtn: document.getElementById('clear-btn'),
        themeToggle: document.getElementById('theme-toggle'),
        downloadBtn: document.getElementById('download-btn'),
        shareBtn: document.getElementById('share-btn'),
        installBtn: document.getElementById('install-btn'),
        copyrightYear: document.getElementById('copyright-year'),
    },

    // --- INITIALIZATION ---
    init() {
        this.registerServiceWorker();
        this.addEventListeners();
        this.initializeTesseract();
        this.initializeInstallPrompt();
        this.initializeCopyright();
        this.initializeTheme();
    },

    registerServiceWorker() {
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('/sw.js')
                    .then(reg => console.log('ServiceWorker registration successful:', reg.scope))
                    .catch(err => console.log('ServiceWorker registration failed:', err));
            });
        }
    },

    addEventListeners() {
        this.elements.imageInput.addEventListener('change', this.handleImageSelect.bind(this));
        this.elements.extractBtn.addEventListener('click', this.handleExtractText.bind(this));
        this.elements.copyBtn.addEventListener('click', this.handleCopyText.bind(this));
        this.elements.clearBtn.addEventListener('click', this.handleClear.bind(this));
        // Drag and Drop Listeners
        this.elements.downloadBtn.addEventListener('click', this.handleDownload.bind(this));
        this.elements.shareBtn.addEventListener('click', this.handleShare.bind(this));
        this.elements.installBtn.addEventListener('click', this.handleInstall.bind(this));
        this.elements.themeToggle.addEventListener('change', this.handleThemeToggle.bind(this));
        this.elements.container.addEventListener('dragover', this.handleDragOver.bind(this));
        this.elements.container.addEventListener('dragleave', this.handleDragLeave.bind(this));
        this.elements.container.addEventListener('drop', this.handleDrop.bind(this));
    },

    async initializeTesseract() {
        this.updateStatus('Initializing OCR Engine...');
        this.elements.progressDiv.classList.remove('hidden');
        this.setFileInputEnabled(false);

        try {
            this.state.tesseractWorker = await Tesseract.createWorker({
                logger: m => {
                    if (m.status === 'loading language model') {
                        this.updateStatus('Loading language model...');
                        this.elements.progressBar.value = m.progress;
                    }
                    console.log(m);
                }
            });
            await this.state.tesseractWorker.loadLanguage('eng');
            await this.state.tesseractWorker.initialize('eng');
            this.state.isWorkerReady = true;
            console.log('Tesseract worker is ready.');
        } catch (error) {
            console.error('Failed to initialize Tesseract:', error);
            this.updateStatus('Error: Failed to load OCR engine. Please refresh.');
        } finally {
            this.elements.progressDiv.classList.add('hidden');
            this.setFileInputEnabled(true);
            this.updateExtractButtonState();
        }
    },

    initializeInstallPrompt() {
        window.addEventListener('beforeinstallprompt', (e) => {
            // Prevent the default mini-infobar from appearing.
            e.preventDefault();
            // Stash the event so it can be triggered later.
            this.state.installPromptEvent = e;
            // Update UI to notify the user they can install the PWA.
            this.elements.installBtn.classList.remove('hidden');
            console.log('PWA install prompt is ready.');
        });

        window.addEventListener('appinstalled', () => {
            // Hide the install button if the app is installed.
            this.elements.installBtn.classList.add('hidden');
            this.state.installPromptEvent = null;
            console.log('PWA was installed.');
        });
    },

    initializeCopyright() {
        if (this.elements.copyrightYear) {
            this.elements.copyrightYear.textContent = new Date().getFullYear();
        }
    },

    initializeTheme() {
        const savedTheme = localStorage.getItem('theme');
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;

        if (savedTheme === 'dark' || (!savedTheme && systemPrefersDark)) {
            document.body.classList.add('dark-mode');
            this.elements.themeToggle.checked = true;
        } else {
            document.body.classList.remove('dark-mode');
            this.elements.themeToggle.checked = false;
        }
    },

    handleThemeToggle() {
        const isDarkMode = this.elements.themeToggle.checked;
        document.body.classList.toggle('dark-mode', isDarkMode);
        localStorage.setItem('theme', isDarkMode ? 'dark' : 'light');
        console.log(`Theme set to ${isDarkMode ? 'dark' : 'light'}`);
    },

    async handleInstall() {
        if (!this.state.installPromptEvent) {
            return;
        }
        // Show the browser's install prompt.
        this.state.installPromptEvent.prompt();
        // Wait for the user to respond to the prompt.
        const { outcome } = await this.state.installPromptEvent.userChoice;
        console.log(`User response to the install prompt: ${outcome}`);
        // We've used the prompt, and can't use it again, so clear it.
        this.state.installPromptEvent = null;
        // Hide the install button regardless of the outcome.
        this.elements.installBtn.classList.add('hidden');
    },

    // --- EVENT HANDLERS ---
    handleImageSelect(event) {
        if (event.target.files && event.target.files.length > 0) {
            this.processFile(event.target.files[0]);
        }
    },

    handleDragOver(event) {
        event.preventDefault();
        this.elements.container.classList.add('drag-over');
    },

    handleDragLeave(event) {
        event.preventDefault();
        this.elements.container.classList.remove('drag-over');
    },

    handleDrop(event) {
        event.preventDefault();
        this.elements.container.classList.remove('drag-over');
        if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
            this.processFile(event.dataTransfer.files[0]);
            // Clear the data transfer to be safe
            event.dataTransfer.clearData();
        }
    },

    processFile(file) {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            this.updateStatus('Error: Please select an image file.');
            return;
        }
        this.state.selectedImage = file; // Set the selected image in the state
        const reader = new FileReader();
        reader.onload = (e) => {
            this.elements.previewImg.src = e.target.result;
            this.elements.previewImg.classList.remove('hidden');
        };
        reader.readAsDataURL(file);
        this.elements.resultDiv.classList.add('hidden');
        this.elements.processedImagePreview.classList.add('hidden'); // Hide processed view on new selection
        this.updateExtractButtonState();
    },

    handleClear() {
        // Reset state
        this.state.selectedImage = null;
        this.elements.imageInput.value = null; // Allows re-selecting the same file

        // Reset UI
        this.elements.previewImg.classList.add('hidden');
        this.elements.previewImg.src = '';
        this.elements.processedImagePreview.classList.add('hidden');
        this.elements.processedPreviewImg.src = '';
        this.elements.resultDiv.classList.add('hidden');
        this.elements.resultText.value = '';
        this.elements.clearBtn.classList.add('hidden');
        this.updateStatus('');

        // Update button states
        this.updateExtractButtonState();
        console.log('Application state cleared.');
    },

    async handleExtractText() {
        if (!this.state.selectedImage || !this.state.isWorkerReady) {
            this.updateStatus('Error: Image not selected or OCR engine not ready.');
            return;
        }

        this.elements.extractBtn.classList.add('loading');
        this.elements.resultDiv.classList.add('hidden');
        this.elements.progressDiv.classList.remove('hidden');
        this.elements.progressBar.value = 0;

        try {
            // --- DESKEWING AND PRE-PROCESSING STEPS ---
            this.updateStatus('Analyzing image orientation...');
            const imageBuffer = await this.state.selectedImage.arrayBuffer();

            // 1. First Pass: Get orientation data to find the skew angle
            const { data: { deskew_angle } } = await this.state.tesseractWorker.recognize(imageBuffer, {
                rotateAuto: false // We will handle rotation manually
            }, {
                image_deskew: true, // Ask Tesseract to calculate the skew angle
                image_psm: 'OSD_ONLY' // Use Orientation and Script Detection mode
            });

            console.log(`Detected skew angle: ${deskew_angle} degrees`);

            // 2. Pre-processing: Rotate the image with Jimp and apply filters
            this.updateStatus('Straightening and cleaning image...');
            const image = await Jimp.read(imageBuffer);

            // Rotate by the negative of the detected angle to straighten it
            image.rotate(-deskew_angle, true) // `true` resizes the canvas to fit the rotated image
                 .greyscale()
                 .contrast(0.5)
                 .normalize();

            const processedImageBuffer = await image.getBufferAsync(Jimp.MIME_PNG);

            // Display the processed image
            const processedImageDataUrl = await image.getBase64Async(Jimp.MIME_PNG);
            this.elements.processedPreviewImg.src = processedImageDataUrl;
            this.elements.processedImagePreview.classList.remove('hidden');

            // 3. Second Pass: Perform the final OCR on the processed image
            this.updateStatus('Recognizing Text...');
            const { data: { text } } = await this.state.tesseractWorker.recognize(processedImageBuffer, {psm: 'SINGLE_BLOCK'}, {
                logger: m => {
                    if (m.status === 'recognizing text') this.elements.progressBar.value = m.progress;
                }
            });

            this.elements.resultText.value = text;
            this.updateResultActions();
            this.elements.resultDiv.classList.remove('hidden');
        } catch (error) {
            console.error('OCR Error:', error);
            this.updateStatus('An error occurred during text extraction.');

        } finally {
            this.elements.progressDiv.classList.add('hidden');
            this.elements.extractBtn.classList.remove('loading');
            this.updateExtractButtonState();
        }
    },

    async handleCopyText() {
        const textToCopy = this.elements.resultText.value;
        if (!textToCopy || !navigator.clipboard) {
            this.updateStatus('Error: Cannot copy text.');
            return;
        }

        try {
            await navigator.clipboard.writeText(textToCopy);

            // Provide clear user feedback
            const originalButtonText = this.elements.copyBtn.textContent;
            this.elements.copyBtn.textContent = 'Copied!';
            this.elements.copyBtn.disabled = true;

            setTimeout(() => {
                this.elements.copyBtn.textContent = originalButtonText;
                this.elements.copyBtn.disabled = false;
            }, 2000); // Revert after 2 seconds
        } catch (err) {
            console.error('Failed to copy text: ', err);
            this.updateStatus('Error: Could not copy text to clipboard.');
        }
    },

    async handleDownload() {
        const textToDownload = this.elements.resultText.value;
        if (!textToDownload) {
            this.updateStatus('Error: No text to download.');
            return;
        }

        // Convert newlines to <br> tags for proper formatting in the Word document.
        const content = `<p>${textToDownload.replace(/\n/g, '<br>')}</p>`;

        try {
            const fileBuffer = await htmlToDocx.asBlob(content);

            // Use a temporary link to trigger the download
            const link = document.createElement('a');
            link.href = URL.createObjectURL(fileBuffer);
            link.download = 'extracted-text.docx';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } catch (err) {
            console.error('Failed to create .docx file:', err);
            this.updateStatus('Error: Could not generate document.');
        }
    },

    async handleShare() {
        const textToShare = this.elements.resultText.value;
        if (navigator.share && textToShare) {
            try {
                await navigator.share({
                    title: 'Text from Sentop Text Extractor',
                    text: textToShare,
                });
                console.log('Text shared successfully');
            } catch (err) {
                console.error('Share failed:', err.message);
            }
        } else {
            this.updateStatus('Error: Web Share not supported or no text to share.');
        }
    },

    // --- UI HELPERS ---
    updateStatus(message) {
        this.elements.statusP.textContent = message;
    },

    setFileInputEnabled(enabled) {
        this.elements.imageInput.disabled = !enabled;
        this.elements.fileLabel.classList.toggle('disabled', !enabled);
    },

    updateExtractButtonState() {
        this.elements.extractBtn.disabled = !this.state.selectedImage || !this.state.isWorkerReady;
        this.elements.clearBtn.classList.toggle('hidden', !this.state.selectedImage);
    },

    updateResultActions() {
        this.elements.shareBtn.classList.toggle('hidden', !('share' in navigator));
    },
};

// Start the application
App.init();