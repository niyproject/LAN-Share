const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let users = {};

io.on('connection', (socket) => {
    socket.on('join-network', (data) => {
        users[socket.id] = data;
        io.emit('update-user-list', users);
    });

    socket.on('send-signal', (payload) => {
        io.to(payload.userToSignal).emit('user-joined', {
            signal: payload.signal,
            callerID: payload.callerID,
            callerName: users[payload.callerID]?.username || "Anonim"
        });
    });

    socket.on('return-signal', (payload) => {
        io.to(payload.callerID).emit('receiving-returned-signal', {
            signal: payload.signal,
            id: socket.id
        });
    });

    socket.on('disconnect', () => {
        delete users[socket.id];
        io.emit('update-user-list', users);
    });
});

server.listen(3000, '0.0.0.0', () => {
    console.log('🚀 Server Bung Transfer lari di port 3000');
});