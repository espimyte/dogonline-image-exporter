// ==UserScript==
// @name         Dog Online Image Exporter
// @namespace    http://tampermonkey.net/
// @version      2.0.0
// @description  Export dogs from Dog Online as images!
// @author       espimyte
// @license      MIT
// @match        https://*.dogonline.net/*
// @icon         https://dogonline.net/img/items/transform/item_nametag.png
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @updateURL    https://raw.githubusercontent.com/espimyte/dogonline-image-exporter/refs/heads/main/dogonline-image-exporter.js
// @downloadURL  https://raw.githubusercontent.com/espimyte/dogonline-image-exporter/refs/heads/main/dogonline-image-exporter.js
// @homepage     https://github.com/espimyte/dogonline-image-exporter
// @homepageURL  https://github.com/espimyte/dogonline-image-exporter
// @run-at       document-body
// ==/UserScript==

(async function() {
    'use strict';

    const ATTRIBUTE_NAME = "dogonline-image-exporter"
    const CONTEXTMENU_ID = "dogonline-image-exporter_contextmenu"
    const STYLESHEET_ID = "dogonline-image-exporter_style"
    
    const STYLE_CONTENT = `
        #${CONTEXTMENU_ID} {
            background-color: #4d8eff;
            color: white;
            border: 3px solid #0771c2;
            border-radius: 12px;
            position: absolute;
            z-index: 1000;
            display: flex;
            flex-direction: column;
        }

        #${CONTEXTMENU_ID} button {
            padding: 5px 10px;
        }

        #${CONTEXTMENU_ID} button:hover {
            background-color: #0771c2
        }

        #${CONTEXTMENU_ID} :last-child {
            border-top: 3px solid #0771c2;
        }
    
    `

    let currentContextMenu; // Currently opened context menu
    let styleLoaded = false;

    /* Downloads exported image */
    function download(filename, canvas) {
        var link = document.createElement('a')
        link.download = filename+'.png'
        link.href = canvas.toDataURL()
        link.click()
    }

    /* Copies exported image to clipboard */
    function copy(canvas) {
        canvas.toBlob(function(blob) {
            navigator.clipboard.write([new ClipboardItem({'image/png': blob})])
        }, 'image/png', 1)
    }

    /* Draws dog to canvas given layers data */
    async function drawDogToCanvas(layers) {
        // Process layers
        layers.sort((a, b) => {
            return (a.zIndex > b.zIndex) || -(a.zIndex < b.zIndex);
        })

        // Create canvas
        const canvas = document.createElement('canvas');
        canvas.height = 1;
        canvas.width = 1;

        const ctx = canvas.getContext('2d')

        // Calculate offset
        const offset = {"x": 0, "y": 0}
        for (let layer of layers) {
            if (layer.origin.x < 0 && -layer.origin.x > offset.x) offset.x = -layer.origin.x
            if (layer.origin.y < 0 && -layer.origin.y > offset.y) offset.y = -layer.origin.y
        }

        // Load all layer images and size canvas
        for (let layer of layers) {
            const layerImage = layer.obj
            if (layerImage.naturalWidth + layer.origin.x > ctx.canvas.width) {
                ctx.canvas.width = layerImage.naturalWidth + layer.origin.x
            }
            if (layerImage.naturalHeight + layer.origin.y > ctx.canvas.height) {
                ctx.canvas.height = layerImage.naturalHeight + layer.origin.y
            }
        }
        ctx.canvas.width += offset.x;
        ctx.canvas.height += offset.y;

        // Draw layers to canvas
        layers.forEach((layer) => {
            const layerImage = layer.obj
            ctx.drawImage(layerImage, offset.x + layer.origin.x, offset.y + layer.origin.y);
        })
        return canvas
    }

    /* Attaches stylesheet */
    function attachStyle() {
        if (!styleLoaded) {
            const style = document.getElementById(STYLESHEET_ID) ?? document.createElement('style')
            style.id = STYLESHEET_ID
            style.textContent = STYLE_CONTENT
            document.head.appendChild(style)
            styleLoaded = true
        }
    }

    /* Removes context menu if it exists */
    function removeContextMenu() {
        if (currentContextMenu) {
            currentContextMenu.remove()
        }
    }

    /* Creates context menu and appends it to document body */
    function createContextMenu(x, y, canvas) {
        const contextMenu = document.createElement("div")
        contextMenu.id = CONTEXTMENU_ID
        contextMenu.style.top = `${y}px`;
        contextMenu.style.left = `${x}px`

        const saveImageButton = document.createElement("button")
        saveImageButton.innerText = 'Save Dog Image'
        saveImageButton.onclick = () => download("dog", canvas)

        const copyImageButton = document.createElement("button")

        copyImageButton.innerText = 'Copy Dog Image'
        copyImageButton.onclick = () => copy(canvas)

        document.body.appendChild(contextMenu)
        contextMenu.appendChild(saveImageButton)
        contextMenu.appendChild(copyImageButton)
        return contextMenu
    }

    /* Attaches a context menu to save/copy an exported image to an element, returns cleanup function */
    function attachContextMenu(images, attachTo) {
        const imagePromises = []
        let cleanup = () => {}

        images.forEach((image) => {
            const imagePromise = new Promise((resolve) => {
                if (image.complete) resolve(image)
                else image.onload = () => resolve(image)
            })
            imagePromises.push(imagePromise)
        })

        Promise.all(imagePromises).then((images) => {
            const layers = []
            images.forEach((image) => {
                const layer = {}
                const parentDiv = image.parentElement
                layer.obj = image
                layer.image = image.src
                layer.origin = {"x": parseInt(parentDiv.style.left), "y": parseInt(parentDiv.style.top)}
                layer.zIndex = parentDiv.style.zIndex
                layers.push(layer)
            })

            drawDogToCanvas(layers).then((canvas) => {
                const openContextMenu = (e) => {
                    e.preventDefault()
                    removeContextMenu()
                    currentContextMenu = createContextMenu(e.clientX + window.scrollX, e.clientY + window.scrollY, canvas)
                }
                attachTo.addEventListener("contextmenu", openContextMenu)
                cleanup = () => attachTo.removeEventListener("contextmenu", openContextMenu)
            })
        })

        return cleanup
    }

    /* Watches for DogRenderer elements and create export image/attach context menus */
    function watchForDogRenderers() {
        const dogRendererEls = document.querySelectorAll('[class*="DogRenderer_dog"')
        if (dogRendererEls.length <= 0) return
        
        for (let entry of Object.entries(dogRendererEls)) {
            const dogRendererEl = entry[1]
            // Setup layer observer
            if (!dogRendererEl.hasAttribute(ATTRIBUTE_NAME)) {
                dogRendererEl.setAttribute(ATTRIBUTE_NAME, true) // Prevent attaching multiple observers
                let cleanup = () => {} // Cleanup event listeners when rerendering
                cleanup = attachContextMenu(dogRendererEl.querySelectorAll("img"), dogRendererEl)
                const layerObserver = new MutationObserver(() => {
                    cleanup()
                    cleanup = attachContextMenu(dogRendererEl.querySelectorAll("img"), dogRendererEl)
                })
                layerObserver.observe(dogRendererEl, { subtree: true, childList: true})
            }
        }
    }

    // Attach stylesheet
    attachStyle()

    // Start watching for DogRenderer elements
    const rendererObserver = new MutationObserver(watchForDogRenderers);
    rendererObserver.observe(document.body, {childList: true, subtree: true})

    // Remove context menu when applicable
    document.body.addEventListener("click", () => removeContextMenu())
    document.body.addEventListener("contextmenu", (e) => {
        if (!e.defaultPrevented) removeContextMenu()
    })
    window.addEventListener("scroll", () => removeContextMenu())

})();