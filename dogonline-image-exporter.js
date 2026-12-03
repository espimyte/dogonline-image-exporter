// ==UserScript==
// @name         Dog Online Image Exporter
// @namespace    http://tampermonkey.net/
// @version      1.0.2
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

    let save_command_id;
    let copy_command_id;

    async function fetchJSONFromURL(url) {
        const response = await fetch(url);
        const json = await response.json()
        return json
    }

    function waitForImageLoad(img) {
        return new Promise(resolve => {
            img.onload = function() {
                resolve()
            }
        })
    }

    function download(dogId, dogName, canvas) {
        var link = document.createElement('a')
        link.download = dogName+"-"+dogId+'.png'
        link.href = canvas.toDataURL()
        link.click()
    }

    function copy(canvas) {
        canvas.toBlob(function(blob) {
            navigator.clipboard.write([new ClipboardItem({'image/png': blob})])
        }, 'image/png', 1)
    }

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
        var imagePromises = []
        for (let layer of layers) {
            const layerImage = new Image()
            layerImage.src = "https://dogonline.net/img/"+layer.image
            imagePromises.push(waitForImageLoad(layerImage))
            layer.obj = layerImage

            if (layerImage.naturalWidth + layer.origin.x > ctx.canvas.width) {
                ctx.canvas.width = layerImage.naturalWidth + layer.origin.x
            }

            if (layerImage.naturalHeight + layer.origin.y > ctx.canvas.height) {
                ctx.canvas.height = layerImage.naturalHeight + layer.origin.y
            }
        }
        ctx.canvas.width += offset.x;
        ctx.canvas.height += offset.y;

        await Promise.all(imagePromises)

        // Draw layers to canvas
        layers.forEach((layer) => {
            const layerImage = layer.obj
            ctx.drawImage(layerImage, offset.x + layer.origin.x, offset.y + layer.origin.y);
        })
        return canvas
    }

    async function getDogImage() {
        // Fetch data
        const dogId = window.location.href.split("/").pop()
        if (!parseInt(dogId)) return

        console.log(`[DOG ONLINE EXPORTER] Readying image for ${dogId}...`)
        const dogStateJson = await fetchJSONFromURL(`https://dogonline.net/api/trpc/dog.getState?batch=1&input={"0":{"json":{"id":"${dogId}"}}}`)
        const dogState = dogStateJson[0].result.data.json.dog
        const uuid = dogState.uuid
        const dogName = dogState.name
        const dogRenderJson = await fetchJSONFromURL(`https://dogonline.net/api/trpc/dog.render?batch=1&input={"0":{"json":{"dogUUID":"${uuid}","breedId":null,"cosmeticIds":null},"meta":{"values":{"breedId":["undefined"],"cosmeticIds":["undefined"]},"v":1}}}`)

        // Process layers
        const layers = dogRenderJson[0].result.data.json

        // Create canvas
        const canvas = await drawDogToCanvas(layers)

        save_command_id = GM_registerMenuCommand("Save Dog Image", () => download(dogId, dogName, canvas))
        copy_command_id = GM_registerMenuCommand("Copy Dog Image", () => copy(canvas))

        console.log(`[DOG ONLINE EXPORTER] Image for ${dogName}-${dogId} ready!`)
    }

    // Run when URL changes
    let previousUrl = "";
    const observer = new MutationObserver(() => {
        if (window.location.href !== previousUrl) {
            previousUrl = window.location.href;
            if (save_command_id) {
                GM_unregisterMenuCommand(save_command_id)
            }
            if (copy_command_id) {
                GM_unregisterMenuCommand(copy_command_id)
            }
            getDogImage()
        }
    });
    observer.observe(document, { subtree: true, childList: true });

})();